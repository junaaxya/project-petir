"""PetirDashboard shared wire contract (Python).

Single source of truth for the edge<->server sync protocol, imported by both the
edge sync worker and the server ingest layer. Neither imports the other.
"""
from __future__ import annotations

from .enums import (
    CalibrationStatus,
    CursorStrategy,
    IngestStatus,
    LightningEventType,
    LightningStatus,
    PowerSensorHealth,
    QualityStatus,
    SystemLevel,
    TableName,
    TABLE_STRATEGY,
    WeatherStatus,
)
from .envelope import (
    Cursor,
    RejectedRow,
    RunMeta,
    SyncBatchEnvelope,
    SyncBatchResponse,
)
from .rows import (
    ROW_MODELS,
    LightningEventRow,
    LightningMinuteSummaryRow,
    PowerMinuteSummaryRow,
    PowerSampleRow,
    SystemEventRow,
    WeatherMinuteSummaryRow,
    WeatherQualityEventRow,
    WeatherSampleRow,
)
from .query import (
    DailyForecastItem,
    DailyForecastResponse,
    ForecastKind,
    ForecastLevel,
    ForecastStatus,
    LightningEventItem,
    LightningEventsExportResponse,
    LightningEventsResponse,
    PaginationMeta,
)

CONTRACT_VERSION = "2.3.0"

__all__ = [
    "CONTRACT_VERSION",
    "CalibrationStatus",
    "CursorStrategy",
    "IngestStatus",
    "LightningEventType",
    "LightningStatus",
    "PowerSensorHealth",
    "QualityStatus",
    "SystemLevel",
    "TableName",
    "TABLE_STRATEGY",
    "WeatherStatus",
    "Cursor",
    "RejectedRow",
    "RunMeta",
    "SyncBatchEnvelope",
    "SyncBatchResponse",
    "ROW_MODELS",
    "LightningEventRow",
    "LightningMinuteSummaryRow",
    "PowerMinuteSummaryRow",
    "PowerSampleRow",
    "SystemEventRow",
    "WeatherMinuteSummaryRow",
    "WeatherQualityEventRow",
    "WeatherSampleRow",
    "DailyForecastItem",
    "DailyForecastResponse",
    "ForecastKind",
    "ForecastLevel",
    "ForecastStatus",
    "LightningEventItem",
    "LightningEventsExportResponse",
    "LightningEventsResponse",
    "PaginationMeta",
]
