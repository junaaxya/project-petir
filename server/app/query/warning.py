from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from app.db import get_session
from app.ingest.auth import check_warning_heartbeat_rate_limit, verify_node_token
from app.models.registry import EdgeNode
from app.query.auth import AccessPrincipal, verify_admin_user
from app.services.warning import (
    MAX_AUDIO_BYTES,
    audio_path,
    create_activation,
    create_audio,
    delete_audio,
    get_activation,
    get_audio_row,
    get_auto_settings,
    get_devices,
    list_activations,
    list_audio,
    list_presets,
    patch_audio,
    put_auto_settings,
    put_preset,
    replace_audio,
    stop_activation,
    update_device_heartbeat,
    warning_error,
)
from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile
from fastapi.responses import FileResponse
from petir_contracts import (
    WarningActivationCreate,
    WarningActivationItem,
    WarningActivationList,
    WarningAudioItem,
    WarningAudioPatch,
    WarningAutoSettings,
    WarningDevicesResponse,
    WarningDeviceHeartbeat,
    WarningPresetItem,
    WarningPresetUpdate,
)
from sqlalchemy.orm import Session

router = APIRouter(prefix="/api/warning", tags=["warning"])
AdminPrincipal = Annotated[AccessPrincipal, Depends(verify_admin_user)]
AudioCategory = Literal["opening", "danger", "test", "closing", "announcement"]


@router.post("/activations", response_model=WarningActivationItem, status_code=201)
def warning_activation_create(
    body: WarningActivationCreate,
    principal: AdminPrincipal,
    session: Session = Depends(get_session),
) -> WarningActivationItem:
    return WarningActivationItem.model_validate(
        create_activation(session, body, requested_by=principal.subject)
    )


@router.post("/activations/{activation_id}/stop", response_model=WarningActivationItem)
def warning_activation_stop(
    activation_id: str,
    principal: AdminPrincipal,
    session: Session = Depends(get_session),
) -> WarningActivationItem:
    return WarningActivationItem.model_validate(
        stop_activation(session, activation_id, requested_by=principal.subject)
    )


@router.get("/activations/{activation_id}", response_model=WarningActivationItem)
def warning_activation_detail(
    activation_id: str,
    _principal: AdminPrincipal,
    session: Session = Depends(get_session),
) -> WarningActivationItem:
    return WarningActivationItem.model_validate(get_activation(session, activation_id))


@router.get("/activations", response_model=WarningActivationList)
def warning_activation_history(
    _principal: AdminPrincipal,
    node: str | None = Query(default=None),
    source: Literal["manual", "automatic", "shadow"] | None = Query(default=None),
    result: Literal[
        "queued", "acknowledged", "executing", "success", "failed", "stopped", "dry_run"
    ]
    | None = Query(default=None),
    from_: datetime | None = Query(default=None, alias="from"),
    to: datetime | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    session: Session = Depends(get_session),
) -> WarningActivationList:
    return WarningActivationList.model_validate(
        list_activations(
            session,
            node_id=node,
            source=source,
            result=result,
            from_dt=from_,
            to_dt=to,
            page=page,
            page_size=page_size,
        )
    )


@router.get("/devices", response_model=WarningDevicesResponse)
def warning_devices(
    _principal: AdminPrincipal,
    node: str = Query(min_length=1),
    session: Session = Depends(get_session),
) -> WarningDevicesResponse:
    return WarningDevicesResponse.model_validate(get_devices(session, node))


@router.post(
    "/devices/heartbeat",
    response_model=WarningDevicesResponse,
    include_in_schema=False,
)
def warning_device_heartbeat(
    body: WarningDeviceHeartbeat,
    node: Annotated[EdgeNode, Depends(verify_node_token)],
    session: Session = Depends(get_session),
) -> WarningDevicesResponse:
    check_warning_heartbeat_rate_limit(node)
    return WarningDevicesResponse.model_validate(
        update_device_heartbeat(
            session,
            authenticated_node=node,
            body=body,
        )
    )


@router.get("/audio", response_model=list[WarningAudioItem])
def warning_audio_list(
    _principal: AdminPrincipal,
    session: Session = Depends(get_session),
) -> list[WarningAudioItem]:
    return [WarningAudioItem.model_validate(item) for item in list_audio(session)]


@router.post("/audio", response_model=WarningAudioItem, status_code=201)
async def warning_audio_upload(
    _principal: AdminPrincipal,
    name: str = Form(min_length=1, max_length=200),
    category: AudioCategory = Form(),
    file: UploadFile = File(),
    session: Session = Depends(get_session),
) -> WarningAudioItem:
    data = await file.read(MAX_AUDIO_BYTES + 1)
    if len(data) > MAX_AUDIO_BYTES:
        raise warning_error(413, "WARNING_AUDIO_TOO_LARGE", "file audio melebihi 10 MB")
    return WarningAudioItem.model_validate(
        create_audio(
            session,
            name=name,
            category=category,
            original_name=file.filename or "audio",
            data=data,
        )
    )


@router.put("/audio/{audio_id}/file", response_model=WarningAudioItem)
async def warning_audio_replace(
    audio_id: str,
    _principal: AdminPrincipal,
    file: UploadFile = File(),
    session: Session = Depends(get_session),
) -> WarningAudioItem:
    data = await file.read(MAX_AUDIO_BYTES + 1)
    if len(data) > MAX_AUDIO_BYTES:
        raise warning_error(413, "WARNING_AUDIO_TOO_LARGE", "file audio melebihi 10 MB")
    row = get_audio_row(session, audio_id)
    return WarningAudioItem.model_validate(
        replace_audio(session, row, original_name=file.filename or "audio", data=data)
    )


@router.patch("/audio/{audio_id}", response_model=WarningAudioItem)
def warning_audio_update(
    audio_id: str,
    body: WarningAudioPatch,
    _principal: AdminPrincipal,
    session: Session = Depends(get_session),
) -> WarningAudioItem:
    return WarningAudioItem.model_validate(
        patch_audio(session, get_audio_row(session, audio_id), body)
    )


@router.delete("/audio/{audio_id}", status_code=204)
def warning_audio_delete(
    audio_id: str,
    _principal: AdminPrincipal,
    session: Session = Depends(get_session),
) -> Response:
    delete_audio(session, get_audio_row(session, audio_id))
    return Response(status_code=204)


@router.get("/audio/{audio_id}/stream")
def warning_audio_stream(
    audio_id: str,
    _principal: AdminPrincipal,
    session: Session = Depends(get_session),
) -> FileResponse:
    row = get_audio_row(session, audio_id)
    media_type = "audio/wav" if row.format == "wav" else "audio/mpeg"
    return FileResponse(
        audio_path(row),
        media_type=media_type,
        filename=row.file_name,
        headers={"Cache-Control": "private, no-store"},
    )


@router.get("/presets", response_model=list[WarningPresetItem])
def warning_presets(
    _principal: AdminPrincipal,
    session: Session = Depends(get_session),
) -> list[WarningPresetItem]:
    return [WarningPresetItem.model_validate(item) for item in list_presets(session)]


@router.put("/presets/{preset_id}", response_model=WarningPresetItem)
def warning_preset_put(
    preset_id: str,
    body: WarningPresetUpdate,
    _principal: AdminPrincipal,
    session: Session = Depends(get_session),
) -> WarningPresetItem:
    return WarningPresetItem.model_validate(put_preset(session, preset_id, body))


@router.get("/auto-settings", response_model=WarningAutoSettings)
def warning_auto_get(
    _principal: AdminPrincipal,
    node: str = Query(min_length=1),
    session: Session = Depends(get_session),
) -> WarningAutoSettings:
    return WarningAutoSettings.model_validate(get_auto_settings(session, node))


@router.put("/auto-settings", response_model=WarningAutoSettings)
def warning_auto_put(
    body: WarningAutoSettings,
    _principal: AdminPrincipal,
    node: str = Query(min_length=1),
    session: Session = Depends(get_session),
) -> WarningAutoSettings:
    return WarningAutoSettings.model_validate(put_auto_settings(session, node, body))
