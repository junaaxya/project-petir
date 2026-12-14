from __future__ import annotations

import hashlib
import io
import math
import uuid
import wave
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from app.models.registry import EdgeNode
from app.models.warning import (
    WarningActivation,
    WarningActivationTimeline,
    WarningAudio,
    WarningAutoSetting,
    WarningDeviceStatus,
    WarningPreset,
)
from app.query.freshness import age_seconds, status_for_node
from app.settings import settings
from fastapi import HTTPException
from mutagen.mp3 import MP3
from petir_contracts import (
    WarningActivationCreate,
    WarningAudioPatch,
    WarningAutoSettings,
    WarningCommandStatusCallback,
    WarningDeviceHeartbeat,
    WarningPresetUpdate,
)
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

ACTIVE_RESULTS = {"queued", "acknowledged", "executing"}
FINAL_RESULTS = {"success", "failed", "stopped", "dry_run"}
ALLOWED_TRANSITIONS = {
    "queued": {"queued", "acknowledged", "executing", "success", "failed", "stopped"},
    "acknowledged": {"acknowledged", "executing", "success", "failed", "stopped"},
    "executing": {"executing", "success", "failed", "stopped"},
    "success": {"success"},
    "failed": {"failed"},
    "stopped": {"stopped"},
    "dry_run": {"dry_run"},
}
DEVICE_NAMES = ("relay", "fort", "speaker", "soundcard", "as3935")
MAX_AUDIO_BYTES = 10 * 1024 * 1024


def now_utc() -> datetime:
    return datetime.now(UTC)


def warning_error(
    status: int, code: str, message: str, **extra: object
) -> HTTPException:
    return HTTPException(
        status_code=status, detail={"code": code, "message": message, **extra}
    )


def require_warning_commands_enabled() -> None:
    if not settings.warning_commands_enabled:
        raise warning_error(
            503,
            "WARNING_COMMANDS_DISABLED",
            "command peringatan dinonaktifkan sampai izin uji fisik diberikan",
        )


def require_node(
    session: Session, node_id: str, *, require_online: bool = False
) -> EdgeNode:
    node = session.get(EdgeNode, node_id)
    if node is None:
        raise warning_error(
            404, "WARNING_NODE_NOT_FOUND", f"node {node_id} tidak ditemukan"
        )
    if not node.enabled:
        raise warning_error(
            403, "WARNING_NODE_DISABLED", f"node {node_id} dinonaktifkan"
        )
    if require_online:
        status = status_for_node(age_seconds(node.last_seen_utc, now_utc()))
        if status != "fresh":
            raise warning_error(
                409,
                "WARNING_NODE_NOT_FRESH",
                f"aktivasi ditolak karena node {node_id} berstatus {status}",
                nodeStatus=status,
            )
    return node


def _timeline(session: Session, activation_id: uuid.UUID) -> list[dict[str, Any]]:
    rows = (
        session.execute(
            select(WarningActivationTimeline)
            .where(WarningActivationTimeline.activation_id == activation_id)
            .order_by(WarningActivationTimeline.reported_at.asc())
        )
        .scalars()
        .all()
    )
    return [
        {
            "status": row.status,
            "message": row.message,
            "reportedAt": row.reported_at,
            "reportedBy": row.reported_by,
            "details": row.details_json,
        }
        for row in rows
    ]


def serialize_activation(
    session: Session, row: WarningActivation, *, include_timeline: bool = True
) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "nodeId": row.node_id,
        "mode": row.mode,
        "source": row.source,
        "sirenDurationSec": row.siren_duration_sec,
        "audioId": str(row.audio_id) if row.audio_id else None,
        "presetId": row.preset_id,
        "volume": row.volume,
        "reason": row.reason,
        "trigger": row.trigger_json,
        "result": row.result,
        "requestedBy": row.requested_by,
        "requestedAt": row.requested_at,
        "updatedAt": row.updated_at,
        "cooldownUntil": row.cooldown_until,
        "stopRequestedAt": row.stop_requested_at,
        "timeline": _timeline(session, row.id) if include_timeline else [],
    }


def _add_timeline(
    session: Session,
    row: WarningActivation,
    status: str,
    *,
    message: str | None,
    reported_by: str | None,
    reported_at: datetime,
    details: dict[str, object] | None = None,
    callback_event_id: str | None = None,
) -> None:
    session.add(
        WarningActivationTimeline(
            activation_id=row.id,
            status=status,
            message=message,
            details_json=details,
            reported_by=reported_by,
            reported_at=reported_at,
            callback_event_id=callback_event_id,
        )
    )


def _cooldown_minutes(session: Session, node_id: str) -> int:
    configured = session.get(WarningAutoSetting, node_id)
    return (
        configured.cooldown_min if configured else settings.warning_default_cooldown_min
    )


def _ensure_cooldown_clear(session: Session, node_id: str, current: datetime) -> None:
    active = (
        session.execute(
            select(WarningActivation)
            .where(WarningActivation.node_id == node_id)
            .where(WarningActivation.cooldown_until > current)
            .order_by(WarningActivation.cooldown_until.desc())
            .limit(1)
        )
        .scalars()
        .first()
    )
    if active:
        raise warning_error(
            409,
            "WARNING_COOLDOWN_ACTIVE",
            f"node {node_id} masih dalam cooldown",
            cooldownUntil=active.cooldown_until.isoformat(),
            activationId=str(active.id),
        )


def _require_devices_ready(session: Session, node_id: str, current: datetime) -> None:
    rows = session.execute(
        select(WarningDeviceStatus).where(WarningDeviceStatus.node_id == node_id)
    ).scalars().all()
    by_name = {row.device: row for row in rows}
    unavailable = []
    for device in DEVICE_NAMES:
        row = by_name.get(device)
        if (
            row is None
            or row.health != "ready"
            or (current - row.updated_at).total_seconds()
            >= settings.warning_device_stale_seconds
        ):
            unavailable.append(device)
    if unavailable:
        raise warning_error(
            409,
            "WARNING_DEVICE_NOT_READY",
            "aktivasi ditolak karena perangkat belum siap atau heartbeat kedaluwarsa",
            devices=unavailable,
        )


def _resolve_audio(session: Session, value: str | None) -> uuid.UUID | None:
    if value is None:
        return None
    try:
        audio_id = uuid.UUID(value)
    except ValueError as exc:
        raise warning_error(
            422, "WARNING_AUDIO_ID_INVALID", "audioId bukan UUID yang valid"
        ) from exc
    audio = session.get(WarningAudio, audio_id)
    if audio is None:
        raise warning_error(
            404, "WARNING_AUDIO_NOT_FOUND", f"audio {value} tidak ditemukan"
        )
    if not audio.active:
        raise warning_error(
            409, "WARNING_AUDIO_INACTIVE", f"audio {value} belum aktif untuk command peringatan"
        )
    return audio_id


def _resolve_preset(session: Session, value: str | None) -> str | None:
    if value is None:
        return None
    preset = session.get(WarningPreset, value)
    if preset is None or not preset.active:
        raise warning_error(
            404, "WARNING_PRESET_NOT_FOUND", f"preset {value} tidak ditemukan"
        )
    return value


def create_activation(
    session: Session, body: WarningActivationCreate, *, requested_by: str
) -> dict[str, Any]:
    require_warning_commands_enabled()
    require_node(session, body.node_id, require_online=True)
    current = now_utc()
    existing = session.execute(
        select(WarningActivation).where(
            WarningActivation.node_id == body.node_id,
            WarningActivation.requested_by == requested_by,
            WarningActivation.idempotency_key == body.idempotency_key,
        )
    ).scalar_one_or_none()
    if existing is not None:
        return serialize_activation(session, existing)
    # Serialize commands per node: the node row is a stable lock target for cooldown.
    session.execute(
        select(EdgeNode.node_id)
        .where(EdgeNode.node_id == body.node_id)
        .with_for_update()
    ).scalar_one()
    existing = session.execute(
        select(WarningActivation).where(
            WarningActivation.node_id == body.node_id,
            WarningActivation.requested_by == requested_by,
            WarningActivation.idempotency_key == body.idempotency_key,
        )
    ).scalar_one_or_none()
    if existing is not None:
        return serialize_activation(session, existing)
    _ensure_cooldown_clear(session, body.node_id, current)
    _require_devices_ready(session, body.node_id, current)
    audio_id = _resolve_audio(session, body.audio_id)
    preset_id = _resolve_preset(session, body.preset_id)
    activation_id = uuid.uuid4()
    cooldown_until = current + timedelta(
        minutes=_cooldown_minutes(session, body.node_id)
    )
    command = {
        "type": "warning_activation",
        "requestId": str(activation_id),
        "nodeId": body.node_id,
        "mode": body.mode,
        "sirenDurationSec": body.siren_duration_sec,
        "audioId": str(audio_id) if audio_id else None,
        "presetId": preset_id,
        "volume": body.volume,
        "reason": body.reason.strip(),
    }
    row = WarningActivation(
        id=activation_id,
        node_id=body.node_id,
        mode=body.mode,
        source="manual",
        siren_duration_sec=body.siren_duration_sec,
        audio_id=audio_id,
        preset_id=preset_id,
        volume=body.volume,
        reason=body.reason.strip(),
        trigger_json=None,
        result="queued",
        requested_by=requested_by,
        requested_at=current,
        updated_at=current,
        cooldown_until=cooldown_until,
        expires_at=current + timedelta(seconds=settings.warning_command_ttl_seconds),
        idempotency_key=body.idempotency_key,
        claim_token=None,
        claim_expires_at=None,
        command_payload_json=command,
    )
    session.add(row)
    _add_timeline(
        session,
        row,
        "queued",
        message="Perintah tersimpan di antrean; server tidak menghubungi perangkat.",
        reported_by=requested_by,
        reported_at=current,
    )
    session.commit()
    return serialize_activation(session, row)


def get_activation(session: Session, activation_id: str) -> dict[str, Any]:
    try:
        parsed = uuid.UUID(activation_id)
    except ValueError as exc:
        raise warning_error(
            404, "WARNING_ACTIVATION_NOT_FOUND", "aktivasi tidak ditemukan"
        ) from exc
    row = session.get(WarningActivation, parsed)
    if row is None:
        raise warning_error(
            404, "WARNING_ACTIVATION_NOT_FOUND", "aktivasi tidak ditemukan"
        )
    return serialize_activation(session, row)


def list_activations(
    session: Session,
    *,
    node_id: str | None,
    source: str | None,
    result: str | None,
    from_dt: datetime | None,
    to_dt: datetime | None,
    page: int,
    page_size: int,
) -> dict[str, Any]:
    query = select(WarningActivation)
    count = select(func.count()).select_from(WarningActivation)
    filters = []
    if node_id:
        filters.append(WarningActivation.node_id == node_id)
    if source:
        filters.append(WarningActivation.source == source)
    if result:
        filters.append(WarningActivation.result == result)
    if from_dt:
        filters.append(WarningActivation.requested_at >= from_dt)
    if to_dt:
        filters.append(WarningActivation.requested_at < to_dt)
    for clause in filters:
        query = query.where(clause)
        count = count.where(clause)
    total = int(session.execute(count).scalar() or 0)
    total_pages = max(1, math.ceil(total / page_size))
    current_page = min(page, total_pages)
    rows = (
        session.execute(
            query.order_by(WarningActivation.requested_at.desc())
            .limit(page_size)
            .offset((current_page - 1) * page_size)
        )
        .scalars()
        .all()
    )
    return {
        "items": [
            serialize_activation(session, row, include_timeline=False) for row in rows
        ],
        "meta": {
            "count": len(rows),
            "page": current_page,
            "page_size": page_size,
            "total_items": total,
            "total_pages": total_pages,
            "has_prev": current_page > 1,
            "has_next": current_page < total_pages,
        },
    }


def stop_activation(
    session: Session, activation_id: str, *, requested_by: str
) -> dict[str, Any]:
    require_warning_commands_enabled()
    try:
        parsed = uuid.UUID(activation_id)
    except ValueError as exc:
        raise warning_error(
            404, "WARNING_ACTIVATION_NOT_FOUND", "aktivasi tidak ditemukan"
        ) from exc
    row = session.get(WarningActivation, parsed)
    if row is None:
        raise warning_error(
            404, "WARNING_ACTIVATION_NOT_FOUND", "aktivasi tidak ditemukan"
        )
    if row.result not in ACTIVE_RESULTS:
        raise warning_error(
            409, "WARNING_ACTIVATION_FINAL", "aktivasi sudah berstatus final"
        )
    current = now_utc()
    if row.stop_requested_at is None:
        row.stop_requested_at = current
        row.stop_command_payload_json = {
            "type": "warning_stop",
            "requestId": str(row.id),
            "nodeId": row.node_id,
        }
        row.updated_at = current
        row.expires_at = current + timedelta(seconds=settings.warning_command_ttl_seconds)
        row.claim_token = None
        row.claim_expires_at = None
        _add_timeline(
            session,
            row,
            row.result,
            message="Permintaan stop masuk antrean; menunggu Pi mengambil perintah.",
            reported_by=requested_by,
            reported_at=current,
            details={"stopRequested": True},
        )
        session.commit()
    return serialize_activation(session, row)


def pending_commands(
    session: Session, node_id: str, limit: int
) -> list[dict[str, Any]]:
    if not settings.warning_commands_enabled:
        return []
    current = now_utc()
    # Expired rows are terminal and must never become latent commands after a gate change.
    session.execute(
        update(WarningActivation)
        .where(WarningActivation.node_id == node_id)
        .where(WarningActivation.result.in_(ACTIVE_RESULTS))
        .where(WarningActivation.expires_at <= current)
        .values(result="failed", updated_at=current)
    )
    rows = (
        session.execute(
            select(WarningActivation)
            .where(WarningActivation.node_id == node_id)
            # Normal delivery is at-most-once after acknowledgement/execution. A stop request
            # is the sole exception because repeating a stop is fail-safe.
            .where(
                (WarningActivation.result == "queued")
                | (WarningActivation.stop_requested_at.is_not(None))
            )
            .where(WarningActivation.expires_at > current)
            .where((WarningActivation.claim_expires_at.is_(None)) | (WarningActivation.claim_expires_at <= current))
            .order_by(WarningActivation.requested_at.asc())
            .limit(limit)
            .with_for_update(skip_locked=True)
        )
        .scalars()
        .all()
    )
    items = []
    for row in rows:
        lease_token = uuid.uuid4().hex
        row.claim_token = lease_token
        row.claim_expires_at = min(
            current + timedelta(seconds=settings.warning_command_lease_seconds),
            row.expires_at,
        )
        command = (
            row.stop_command_payload_json
            if row.stop_requested_at is not None and row.stop_command_payload_json
            else row.command_payload_json
        )
        command = {**command, "leaseToken": lease_token, "expiresAt": row.expires_at.isoformat()}
        items.append(
            {
                "requestId": str(row.id),
                "nodeId": row.node_id,
                "status": row.result,
                "command": command,
                "cooldownUntil": row.cooldown_until.isoformat(),
            }
        )
    session.commit()
    return items


def apply_command_status(
    session: Session,
    *,
    authenticated_node: EdgeNode,
    body: WarningCommandStatusCallback,
) -> dict[str, Any]:
    require_warning_commands_enabled()
    if body.node_id != authenticated_node.node_id:
        raise warning_error(
            403, "WARNING_NODE_BINDING_MISMATCH", "nodeId tidak cocok dengan token"
        )
    try:
        activation_id = uuid.UUID(body.request_id)
    except ValueError as exc:
        raise warning_error(
            404, "WARNING_ACTIVATION_NOT_FOUND", "aktivasi tidak ditemukan"
        ) from exc
    receipt_at = now_utc()
    row = session.execute(
        select(WarningActivation)
        .where(WarningActivation.id == activation_id)
        .with_for_update()
    ).scalar_one_or_none()
    if row is None or row.node_id != authenticated_node.node_id:
        raise warning_error(404, "WARNING_ACTIVATION_NOT_FOUND", "aktivasi tidak ditemukan")
    prior_event = session.execute(
        select(WarningActivationTimeline).where(
            WarningActivationTimeline.callback_event_id == body.callback_event_id
        )
    ).scalar_one_or_none()
    if prior_event is not None:
        if prior_event.activation_id != row.id:
            raise warning_error(409, "WARNING_CALLBACK_EVENT_CONFLICT", "callbackEventId sudah digunakan")
        return serialize_activation(session, row)
    if row.expires_at <= receipt_at:
        if row.result in ACTIVE_RESULTS:
            row.result = "failed"
            row.updated_at = receipt_at
            row.claim_token = None
            row.claim_expires_at = None
            _add_timeline(
                session,
                row,
                "failed",
                message="Command kedaluwarsa sebelum callback diterima server.",
                reported_by="server",
                reported_at=receipt_at,
                details={"reason": "command_expired"},
            )
            session.commit()
        raise warning_error(409, "WARNING_COMMAND_EXPIRED", "command telah kedaluwarsa")
    if (
        row.claim_token != body.lease_token
        or row.claim_expires_at is None
        or row.claim_expires_at < receipt_at
    ):
        raise warning_error(409, "WARNING_COMMAND_LEASE_INVALID", "lease command tidak valid atau kedaluwarsa")
    if body.status not in ALLOWED_TRANSITIONS.get(row.result, set()):
        raise warning_error(
            409,
            "WARNING_STATUS_TRANSITION_INVALID",
            f"transisi {row.result} ke {body.status} tidak diizinkan",
        )
    reported_at = body.reported_at or receipt_at
    if abs((reported_at - receipt_at).total_seconds()) > settings.warning_callback_max_clock_skew_seconds:
        raise warning_error(422, "WARNING_CALLBACK_TIME_INVALID", "reportedAt di luar batas waktu server")
    row.result = body.status
    row.updated_at = receipt_at
    _add_timeline(
        session,
        row,
        body.status,
        message=body.message,
        reported_by=authenticated_node.node_id,
        reported_at=reported_at,
        details=body.details,
        callback_event_id=body.callback_event_id,
    )
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        # The partial unique index is the final arbitration for concurrent retries.
        prior_event = session.execute(
            select(WarningActivationTimeline).where(
                WarningActivationTimeline.callback_event_id == body.callback_event_id
            )
        ).scalar_one_or_none()
        if prior_event is not None and prior_event.activation_id == activation_id:
            refreshed = session.get(WarningActivation, activation_id)
            assert refreshed is not None
            return serialize_activation(session, refreshed)
        raise
    return serialize_activation(session, row)


def get_devices(session: Session, node_id: str) -> dict[str, Any]:
    require_node(session, node_id)
    rows = (
        session.execute(
            select(WarningDeviceStatus).where(WarningDeviceStatus.node_id == node_id)
        )
        .scalars()
        .all()
    )
    by_name = {row.device: row for row in rows}
    current = now_utc()
    result: dict[str, Any] = {"nodeId": node_id}
    for name in DEVICE_NAMES:
        row = by_name.get(name)
        stale = bool(
            row
            and (current - row.updated_at).total_seconds()
            >= settings.warning_device_stale_seconds
        )
        result[name] = {
            "health": "unknown" if stale else (row.health if row else "unknown"),
            "detail": (
                "Heartbeat perangkat kedaluwarsa; status aktual tidak diketahui."
                if stale
                else (row.detail if row else "Belum ada heartbeat perangkat.")
            ),
            "updatedAt": row.updated_at if row else None,
        }
    return result


def update_device_heartbeat(
    session: Session,
    *,
    authenticated_node: EdgeNode,
    body: WarningDeviceHeartbeat,
) -> dict[str, Any]:
    if body.node_id != authenticated_node.node_id:
        raise warning_error(
            403, "WARNING_NODE_BINDING_MISMATCH", "nodeId tidak cocok dengan token"
        )
    current = now_utc()
    for device in DEVICE_NAMES:
        item = getattr(body.devices, device)
        insert_stmt = pg_insert(WarningDeviceStatus).values(
            node_id=authenticated_node.node_id,
            device=device,
            health=item.health,
            detail=item.detail,
            updated_at=current,
        )
        session.execute(
            insert_stmt.on_conflict_do_update(
                index_elements=["node_id", "device"],
                set_={
                    "health": insert_stmt.excluded.health,
                    "detail": insert_stmt.excluded.detail,
                    "updated_at": insert_stmt.excluded.updated_at,
                },
            )
        )
    session.commit()
    return get_devices(session, authenticated_node.node_id)


def serialize_audio(row: WarningAudio) -> dict[str, Any]:
    return {
        "id": str(row.id),
        "name": row.name,
        "category": row.category,
        "fileName": row.file_name,
        "format": row.format,
        "sizeBytes": row.size_bytes,
        "durationSec": row.duration_sec,
        "uploadedAt": row.uploaded_at,
        "active": row.active,
        "sha256": row.sha256,
    }


def list_audio(session: Session) -> list[dict[str, Any]]:
    rows = session.execute(
        select(WarningAudio).order_by(WarningAudio.uploaded_at.desc())
    ).scalars()
    return [serialize_audio(row) for row in rows]


def inspect_audio(data: bytes) -> tuple[str, float, str]:
    if not data:
        raise warning_error(422, "WARNING_AUDIO_EMPTY", "file audio kosong")
    if len(data) > MAX_AUDIO_BYTES:
        raise warning_error(413, "WARNING_AUDIO_TOO_LARGE", "file audio melebihi 10 MB")
    try:
        if data.startswith(b"RIFF") and data[8:12] == b"WAVE":
            with wave.open(io.BytesIO(data), "rb") as wav:
                duration = wav.getnframes() / float(wav.getframerate())
            fmt = "wav"
        elif data.startswith(b"ID3") or (
            len(data) >= 2 and data[0] == 0xFF and data[1] & 0xE0 == 0xE0
        ):
            duration = float(MP3(io.BytesIO(data)).info.length)
            fmt = "mp3"
        else:
            raise warning_error(
                422,
                "WARNING_AUDIO_MAGIC_INVALID",
                "file harus WAV RIFF/WAVE atau MP3 yang valid",
            )
    except HTTPException:
        raise
    except Exception as exc:
        raise warning_error(
            422, "WARNING_AUDIO_INVALID", "struktur audio tidak valid"
        ) from exc
    if duration <= 0 or duration > 180:
        raise warning_error(
            422, "WARNING_AUDIO_DURATION_INVALID", "durasi harus 0–180 detik"
        )
    return fmt, duration, hashlib.sha256(data).hexdigest()


def _audio_root() -> Path:
    root = Path(settings.warning_audio_dir).resolve()
    root.mkdir(parents=True, exist_ok=True, mode=0o750)
    return root


def _write_audio(data: bytes, fmt: str) -> str:
    storage_name = f"{uuid.uuid4().hex}.{fmt}"
    path = _audio_root() / storage_name
    path.write_bytes(data)
    path.chmod(0o640)
    return storage_name


def create_audio(
    session: Session,
    *,
    name: str,
    category: str,
    original_name: str,
    data: bytes,
) -> dict[str, Any]:
    if not name.strip():
        raise warning_error(
            422, "WARNING_AUDIO_NAME_INVALID", "nama audio tidak boleh kosong"
        )
    fmt, duration, digest = inspect_audio(data)
    storage_name = _write_audio(data, fmt)
    row = WarningAudio(
        id=uuid.uuid4(),
        name=name.strip(),
        category=category,
        file_name=Path(original_name).name,
        storage_name=storage_name,
        format=fmt,
        size_bytes=len(data),
        duration_sec=duration,
        uploaded_at=now_utc(),
        active=False,
        sha256=digest,
    )
    session.add(row)
    session.commit()
    return serialize_audio(row)


def get_audio_row(session: Session, audio_id: str) -> WarningAudio:
    try:
        parsed = uuid.UUID(audio_id)
    except ValueError as exc:
        raise warning_error(
            404, "WARNING_AUDIO_NOT_FOUND", "audio tidak ditemukan"
        ) from exc
    row = session.get(WarningAudio, parsed)
    if row is None:
        raise warning_error(404, "WARNING_AUDIO_NOT_FOUND", "audio tidak ditemukan")
    return row


def replace_audio(
    session: Session, row: WarningAudio, *, original_name: str, data: bytes
) -> dict[str, Any]:
    fmt, duration, digest = inspect_audio(data)
    old_path = _audio_root() / row.storage_name
    new_name = _write_audio(data, fmt)
    row.file_name = Path(original_name).name
    row.storage_name = new_name
    row.format = fmt
    row.size_bytes = len(data)
    row.duration_sec = duration
    row.sha256 = digest
    row.uploaded_at = now_utc()
    session.commit()
    old_path.unlink(missing_ok=True)
    return serialize_audio(row)


def patch_audio(
    session: Session, row: WarningAudio, body: WarningAudioPatch
) -> dict[str, Any]:
    if body.name is not None:
        row.name = body.name.strip()
    if body.active is not None:
        if body.active:
            session.execute(
                update(WarningAudio)
                .where(WarningAudio.category == row.category)
                .where(WarningAudio.id != row.id)
                .values(active=False)
            )
        row.active = body.active
    session.commit()
    return serialize_audio(row)


def delete_audio(session: Session, row: WarningAudio) -> None:
    presets = session.execute(
        select(WarningPreset).where(WarningPreset.active.is_(True))
    ).scalars()
    for preset in presets:
        if any(
            step.get("kind") == "audio" and step.get("audioId") == str(row.id)
            for step in preset.steps_json
        ):
            raise warning_error(
                409,
                "WARNING_AUDIO_IN_USE",
                f"audio masih digunakan preset aktif {preset.id}",
            )
    path = _audio_root() / row.storage_name
    session.delete(row)
    session.commit()
    path.unlink(missing_ok=True)


def audio_path(row: WarningAudio) -> Path:
    path = (_audio_root() / row.storage_name).resolve()
    if path.parent != _audio_root() or not path.is_file():
        raise warning_error(
            404, "WARNING_AUDIO_FILE_NOT_FOUND", "file audio tidak ditemukan"
        )
    return path


def serialize_preset(row: WarningPreset) -> dict[str, Any]:
    return {
        "id": row.id,
        "name": row.name,
        "volume": row.volume,
        "fortMode": row.fort_mode,
        "steps": row.steps_json,
        "active": row.active,
        "updatedAt": row.updated_at,
    }


def list_presets(session: Session) -> list[dict[str, Any]]:
    return [
        serialize_preset(row)
        for row in session.execute(
            select(WarningPreset).order_by(WarningPreset.id)
        ).scalars()
    ]


def put_preset(
    session: Session, preset_id: str, body: WarningPresetUpdate
) -> dict[str, Any]:
    steps = [step.model_dump(by_alias=True) for step in body.steps]
    for step in steps:
        if step["kind"] == "audio":
            _resolve_audio(session, str(step["audioId"]))
    row = session.get(WarningPreset, preset_id)
    current = now_utc()
    if row is None:
        row = WarningPreset(id=preset_id, active=True)
        session.add(row)
    row.name = body.name.strip()
    row.volume = body.volume
    row.fort_mode = body.fort_mode
    row.steps_json = steps
    row.updated_at = current
    session.commit()
    return serialize_preset(row)


def serialize_auto(row: WarningAutoSetting | None) -> dict[str, Any]:
    if row is None:
        return {
            "enabled": False,
            "shadowMode": True,
            "radiusKm": 20.0,
            "cooldownMin": settings.warning_default_cooldown_min,
            "volume": 80,
            "presetId": None,
            "validationStatus": "pending",
        }
    return {
        "enabled": row.enabled,
        "shadowMode": row.shadow_mode,
        "radiusKm": row.radius_km,
        "cooldownMin": row.cooldown_min,
        "volume": row.volume,
        "presetId": row.preset_id,
        "validationStatus": row.validation_status,
    }


def get_auto_settings(session: Session, node_id: str) -> dict[str, Any]:
    require_node(session, node_id)
    return serialize_auto(session.get(WarningAutoSetting, node_id))


def put_auto_settings(
    session: Session, node_id: str, body: WarningAutoSettings
) -> dict[str, Any]:
    if not settings.warning_commands_enabled and (
        body.enabled or not body.shadow_mode
    ):
        raise warning_error(
            503,
            "WARNING_COMMANDS_DISABLED",
            "auto-settings live dinonaktifkan sampai izin uji fisik diberikan",
        )
    require_node(session, node_id)
    row = session.get(WarningAutoSetting, node_id)
    if body.enabled and (
        row is None
        or row.validation_status != "validated"
        or body.validation_status != "validated"
    ):
        raise warning_error(
            409,
            "WARNING_AUTO_NOT_VALIDATED",
            "auto-settings tidak boleh diaktifkan sebelum validationStatus=validated",
        )
    preset_id = _resolve_preset(session, body.preset_id)
    if row is None:
        row = WarningAutoSetting(node_id=node_id)
        session.add(row)
    row.enabled = body.enabled
    row.shadow_mode = body.shadow_mode
    row.radius_km = body.radius_km
    row.cooldown_min = body.cooldown_min
    row.volume = body.volume
    row.preset_id = preset_id
    row.validation_status = body.validation_status
    row.updated_at = now_utc()
    session.commit()
    return serialize_auto(row)
