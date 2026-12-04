from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

WarningMode = Literal["siren", "speaker", "both"]
WarningSource = Literal["manual", "automatic", "shadow"]
WarningResult = Literal[
    "queued", "acknowledged", "executing", "success", "failed", "stopped", "dry_run"
]
WarningDeviceHealth = Literal["ready", "active", "fault", "unknown"]
WarningAudioCategory = Literal["opening", "danger", "test", "closing", "announcement"]
WarningAudioFormat = Literal["wav", "mp3"]
WarningValidationStatus = Literal["pending", "validated", "rejected"]
WarningFortMode = Literal["whole_sequence", "alarm_only", "off"]


class _WarningModel(BaseModel):
    model_config = ConfigDict(
        extra="forbid", populate_by_name=True, allow_inf_nan=False
    )


class WarningActivationCreate(_WarningModel):
    node_id: str = Field(alias="nodeId", min_length=1)
    idempotency_key: str = Field(alias="idempotencyKey", min_length=16, max_length=128)
    mode: WarningMode
    siren_duration_sec: int | None = Field(
        default=None, alias="sirenDurationSec", ge=1, le=60
    )
    audio_id: str | None = Field(default=None, alias="audioId")
    preset_id: str | None = Field(default=None, alias="presetId")
    volume: int = Field(ge=0, le=100)
    reason: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def validate_targets(self):
        if not self.reason.strip():
            raise ValueError("reason must not be blank")
        if self.mode in {"siren", "both"} and self.siren_duration_sec is None:
            raise ValueError("sirenDurationSec is required for siren mode")
        if self.mode in {"speaker", "both"} and not (self.audio_id or self.preset_id):
            raise ValueError("audioId or presetId is required for speaker mode")
        return self


class WarningActivationTimelineItem(_WarningModel):
    status: WarningResult
    message: str | None = None
    reported_at: datetime = Field(alias="reportedAt")
    reported_by: str | None = Field(default=None, alias="reportedBy")
    details: dict[str, object] | None = None


class WarningActivationItem(_WarningModel):
    id: str
    node_id: str = Field(alias="nodeId")
    mode: WarningMode
    source: WarningSource
    siren_duration_sec: int | None = Field(alias="sirenDurationSec")
    audio_id: str | None = Field(alias="audioId")
    preset_id: str | None = Field(alias="presetId")
    volume: int
    reason: str
    trigger: dict[str, object] | None = None
    result: WarningResult
    requested_by: str = Field(alias="requestedBy")
    requested_at: datetime = Field(alias="requestedAt")
    updated_at: datetime = Field(alias="updatedAt")
    cooldown_until: datetime = Field(alias="cooldownUntil")
    stop_requested_at: datetime | None = Field(default=None, alias="stopRequestedAt")
    timeline: list[WarningActivationTimelineItem] = Field(default_factory=list)


class WarningActivationList(_WarningModel):
    items: list[WarningActivationItem]
    meta: dict[str, int | bool]


class WarningDeviceItem(_WarningModel):
    health: WarningDeviceHealth
    detail: str | None
    updated_at: datetime | None = Field(alias="updatedAt")


class WarningDevicesResponse(_WarningModel):
    node_id: str = Field(alias="nodeId")
    relay: WarningDeviceItem
    fort: WarningDeviceItem
    speaker: WarningDeviceItem
    soundcard: WarningDeviceItem
    as3935: WarningDeviceItem


class WarningDeviceHeartbeatItem(_WarningModel):
    health: WarningDeviceHealth
    detail: str | None = Field(default=None, max_length=500)


class WarningDeviceInventory(_WarningModel):
    relay: WarningDeviceHeartbeatItem
    fort: WarningDeviceHeartbeatItem
    speaker: WarningDeviceHeartbeatItem
    soundcard: WarningDeviceHeartbeatItem
    as3935: WarningDeviceHeartbeatItem


class WarningDeviceHeartbeat(_WarningModel):
    node_id: str = Field(alias="nodeId", min_length=1, max_length=200)
    devices: WarningDeviceInventory


class WarningAudioItem(_WarningModel):
    id: str
    name: str
    category: WarningAudioCategory
    file_name: str = Field(alias="fileName")
    format: WarningAudioFormat
    size_bytes: int = Field(alias="sizeBytes", ge=1, le=10 * 1024 * 1024)
    duration_sec: float = Field(alias="durationSec", gt=0, le=180)
    uploaded_at: datetime = Field(alias="uploadedAt")
    active: bool
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class WarningAudioPatch(_WarningModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    active: bool | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("name must not be blank")
        return value


class WarningFortStep(_WarningModel):
    kind: Literal["fort"]
    state: Literal["on", "off"]


class WarningAudioStep(_WarningModel):
    kind: Literal["audio"]
    audio_id: str = Field(alias="audioId", min_length=1)
    duration_sec: int | None = Field(default=None, alias="durationSec", ge=1, le=180)


class WarningPauseStep(_WarningModel):
    kind: Literal["pause"]
    duration_sec: int = Field(alias="durationSec", ge=1, le=180)


WarningPresetStep = Annotated[
    WarningFortStep | WarningAudioStep | WarningPauseStep, Field(discriminator="kind")
]


class WarningPresetUpdate(_WarningModel):
    name: str = Field(min_length=1, max_length=200)
    volume: int = Field(ge=0, le=100)
    fort_mode: WarningFortMode = Field(alias="fortMode")
    steps: list[WarningPresetStep] = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("name must not be blank")
        return value


class WarningPresetItem(WarningPresetUpdate):
    id: str
    active: bool = True
    updated_at: datetime = Field(alias="updatedAt")


class WarningAutoSettings(_WarningModel):
    enabled: bool
    shadow_mode: bool = Field(alias="shadowMode")
    radius_km: float = Field(alias="radiusKm", gt=0, le=100)
    cooldown_min: int = Field(alias="cooldownMin", ge=1, le=1440)
    volume: int = Field(ge=0, le=100)
    preset_id: str | None = Field(alias="presetId")
    validation_status: WarningValidationStatus = Field(alias="validationStatus")


class WarningCommandItem(_WarningModel):
    request_id: str = Field(alias="requestId")
    node_id: str = Field(alias="nodeId")
    status: WarningResult
    command: dict[str, object]
    cooldown_until: datetime = Field(alias="cooldownUntil")


class WarningCommandStatusCallback(_WarningModel):
    callback_event_id: str = Field(alias="callbackEventId", min_length=16, max_length=128)
    lease_token: str = Field(alias="leaseToken", min_length=16, max_length=128)
    request_id: str = Field(alias="requestId", min_length=1)
    node_id: str = Field(alias="nodeId", min_length=1)
    status: WarningResult
    message: str | None = None
    details: dict[str, object] | None = None
    reported_at: datetime | None = Field(default=None, alias="reportedAt")
