// PetirDashboard shared wire contract (TypeScript).
// Mirrors ../schema/*.json. Consumed by the Next.js dashboard (web/) for both
// the ingest envelope shape and the read-path API response types.

export const CONTRACT_VERSION = "2.5.0";

export type TableName =
  | "weather_samples"
  | "weather_minute_summary"
  | "lightning_events"
  | "lightning_minute_summary"
  | "weather_quality_events"
  | "system_events"
  | "power_samples"
  | "power_minute_summary";

export type CursorStrategy = "append" | "summary";
export type WeatherStatus = "ok" | "warn" | "degraded" | "invalid" | "no_data";
export type LightningStatus = "quiet" | "noise" | "disturber" | "activity" | "saturated" | "no_data";
export type LightningEventType = "lightning" | "disturber" | "noise";
export type QualityStatus = "ok" | "warn" | "invalid";
export type SystemLevel = "debug" | "info" | "warn" | "error" | "critical";
export type IngestStatus = "accepted" | "partial" | "rejected";
export type NodeStatus = "fresh" | "stale" | "offline" | "no_data";
export type StreamKind = "cadence" | "event";
export type StreamStatus = NodeStatus | "idle" | "unknown";
export type PowerSensorHealth = "ok" | "not_ready" | "overflow" | "error" | "unavailable";
export type CalibrationStatus = "nominal_unvalidated" | "multimeter_validated" | "invalid" | "unknown";
export type WanFailoverPrimaryBadge = "ethernet-primary" | "wifi-fallback" | "unknown";
export type WanFailoverUplinkKind = "ethernet" | "wifi" | "unknown";

export interface Cursor {
  strategy?: CursorStrategy | null;
  last_edge_id?: number | null;
  last_change_seq?: number | null;
}

export interface RunMeta {
  started_at_utc?: string | null;
  duration_ms?: number | null;
  sequence?: number | null;
}

export interface SyncBatchEnvelope {
  contract_version: string;
  node_id: string;
  db_epoch: string;
  run_id: string;
  run?: RunMeta;
  table: TableName;
  cursor: Cursor;
  rows: Record<string, unknown>[];
}

export interface RejectedRow {
  index: number;
  reason: string;
  field?: string | null;
}

export interface SyncBatchResponse {
  run_id: string;
  table: TableName;
  status: IngestStatus;
  accepted: number;
  rejected: RejectedRow[];
  accepted_cursor: Cursor;
  server_contract_version: string;
}

export interface StreamFreshness {
  table: string;
  kind: StreamKind;
  last_ts_utc: string | null;
  age_seconds: number | null;
  status: StreamStatus;
}

export interface WanFailoverHealthCheck {
  iface: string | null;
  connection: string | null;
  ipv4: string | null;
  gateway: string | null;
  ok: boolean | null;
  detail: string | null;
  route_metric: number | null;
}

export interface WanFailoverDecision {
  eth_fail_count: number | null;
  eth_recover_count: number | null;
  fail_threshold: number | null;
  recover_threshold: number | null;
  last_change: string | null;
  last_event: string | null;
}

export interface WanFailoverRoute {
  iface: string | null;
  gateway: string | null;
  metric: number | null;
  kind: string | null;
  raw: string | null;
}

export interface WanFailoverFrontendSummary {
  badge: WanFailoverPrimaryBadge | null;
  message: string | null;
  recommended_color: string | null;
}

export interface WanFailoverEvent {
  ts_utc: string | null;
  event_type: string | null;
  active_uplink_iface: string | null;
  active_uplink_kind: WanFailoverUplinkKind | string | null;
  message: string | null;
  details?: Record<string, unknown> | null;
}

export interface WanFailoverStatus {
  available: boolean;
  ts_utc: string | null;
  mode: string | null;
  active_uplink_iface: string | null;
  active_uplink_kind: WanFailoverUplinkKind | string | null;
  primary_badge: WanFailoverPrimaryBadge;
  message: string;
  decision: WanFailoverDecision;
  checks: {
    eth: WanFailoverHealthCheck;
    wifi: WanFailoverHealthCheck;
  };
  default_routes: WanFailoverRoute[];
  frontend_summary: WanFailoverFrontendSummary;
  recent_events: WanFailoverEvent[];
}

export interface HealthResponse {
  node_id: string | null;
  node_status: NodeStatus;
  last_seen_utc: string | null;
  sync_lag_seconds: number | null;
  streams: StreamFreshness[];
  wan_failover?: WanFailoverStatus | null;
}

export interface WeatherSampleRow {
  edge_id: number;
  ts_pi_utc: string;
  source?: string | null;
  device?: string | null;
  sensor?: string | null;
  temperature_c?: number | null;
  humidity_pct?: number | null;
  pressure_hpa?: number | null;
  illuminance_lux?: number | null;
  rain_mm?: number | null;
  wind_speed_ms?: number | null;
  wind_dir_code?: number | null;
  wind_dir_deg?: number | null;
  raw_json?: Record<string, unknown> | string | null;
  ingest_run_id?: number | null;
  created_at_utc: string;
}

export interface PowerSampleRow {
  edge_id: number;
  ts_pi_utc: string;
  source?: string | null;
  device?: string | null;
  sensor?: string | null;
  bus_voltage_v?: number | null;
  shunt_voltage_mv?: number | null;
  current_a?: number | null;
  power_w?: number | null;
  energy_wh?: number | null;
  conversion_ready: boolean;
  overflow: boolean;
  sensor_health: PowerSensorHealth;
  calibration_status: CalibrationStatus;
  raw_json?: Record<string, unknown> | string | null;
  ingest_run_id?: number | null;
  created_at_utc: string;
}

export interface PowerMinuteSummaryRow {
  change_seq: number;
  minute_utc: string;
  source: string;
  device: string;
  sample_count?: number | null;
  ready_count?: number | null;
  overflow_count?: number | null;
  invalid_count?: number | null;
  bus_voltage_avg_v?: number | null;
  bus_voltage_min_v?: number | null;
  bus_voltage_max_v?: number | null;
  shunt_voltage_avg_mv?: number | null;
  shunt_voltage_min_mv?: number | null;
  shunt_voltage_max_mv?: number | null;
  current_avg_a?: number | null;
  current_min_a?: number | null;
  current_max_a?: number | null;
  power_avg_w?: number | null;
  power_min_w?: number | null;
  power_max_w?: number | null;
  energy_wh_last?: number | null;
  conversion_ready: boolean;
  overflow: boolean;
  sensor_health: PowerSensorHealth;
  calibration_status: CalibrationStatus;
  last_sample_ts_utc?: string | null;
  updated_at_utc: string;
}

export interface WeatherMinuteSummaryRow {
  change_seq: number;
  minute_utc: string;
  source: string;
  device: string;
  sample_count?: number | null;
  metric_sample_count?: number | null;
  valid_sample_count?: number | null;
  warn_sample_count?: number | null;
  invalid_sample_count?: number | null;
  status?: WeatherStatus | null;
  degraded?: boolean | null;
  temperature_avg?: number | null;
  temperature_min?: number | null;
  temperature_max?: number | null;
  humidity_avg?: number | null;
  humidity_min?: number | null;
  humidity_max?: number | null;
  pressure_avg?: number | null;
  pressure_min?: number | null;
  pressure_max?: number | null;
  illuminance_avg?: number | null;
  illuminance_min?: number | null;
  illuminance_max?: number | null;
  rain_max?: number | null;
  wind_speed_avg?: number | null;
  wind_speed_max?: number | null;
  latest_wind_dir_deg?: number | null;
  last_sample_ts_utc?: string | null;
  updated_at_utc: string;
}

export interface LightningEventRow {
  edge_id: number;
  ts_pi_utc: string;
  source?: string | null;
  device?: string | null;
  sensor?: string | null;
  event_type?: LightningEventType | null;
  distance_km?: number | null;
  energy_raw?: number | null;
  noise_level?: number | null;
  irq_source?: number | null;
  raw_line?: string | null;
  ingest_run_id?: number | null;
  created_at_utc: string;
}

export interface LightningMinuteSummaryRow {
  change_seq: number;
  minute_utc: string;
  source: string;
  device: string;
  lightning_count?: number | null;
  disturber_count?: number | null;
  noise_window_count?: number | null;
  noise_event_count?: number | null;
  status?: LightningStatus | null;
  last_event_ts_utc?: string | null;
  last_distance_km?: number | null;
  max_energy_raw?: number | null;
  updated_at_utc: string;
}

export interface WeatherQualityEventRow {
  edge_id: number;
  ts_pi_utc?: string | null;
  minute_utc?: string | null;
  sample_ts_utc?: string | null;
  source?: string | null;
  device?: string | null;
  quality_status?: QualityStatus | null;
  reason_codes?: string | string[] | null;
  message?: string | null;
  details_json?: Record<string, unknown> | string | null;
  created_at_utc: string;
}

export interface SystemEventRow {
  edge_id: number;
  ts_pi_utc: string;
  source?: string | null;
  level?: SystemLevel | null;
  event_type?: string | null;
  message?: string | null;
  details_json?: Record<string, unknown> | string | null;
  created_at_utc: string;
}

export interface HistoryPoint {
  bucket: string;
  [metric: string]: number | string | null;
}

export interface HistoryResponse {
  node_id: string;
  interval: string;
  from: string;
  to: string;
  series: HistoryPoint[];
  meta: { count: number; downsampled: boolean };
}

export interface ApiError {
  error: { code: string; message: string };
}

export type DailyForecastKind = "petir" | "hujan" | "angin";
export type DailyForecastLevel = "rendah" | "sedang" | "tinggi";
export type DailyForecastStatus = "available" | "insufficient_data" | "stale_data";

export interface DailyForecastItem {
  kind: DailyForecastKind;
  label: string;
  score: number;
  level: DailyForecastLevel;
  peak_window: string | null;
  reasons: string[];
}

export interface DailyForecastResponse {
  node_id: string | null;
  forecast_date_wib: string;
  today_label: string;
  timezone: "Asia/Jakarta";
  computed_at_utc: string;
  status: DailyForecastStatus;
  sample_count: number;
  latest_sample_utc: string | null;
  items: DailyForecastItem[];
}

export interface LightningEventItem {
  event_id?: string | null;
  edge_id?: number | null;
  ts_pi_utc: string;
  event_type: LightningEventType | null;
  distance_km: number | null;
  energy_raw?: number | null;
  noise_level?: number | null;
  source?: string | null;
  device?: string | null;
}

export interface PaginationMeta {
  count: number;
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
  has_prev: boolean;
  has_next: boolean;
  requested_limit?: number | null;
  scope?: string | null;
}

export interface LightningEventsResponse {
  node_id: string | null;
  items: LightningEventItem[];
  meta: PaginationMeta;
}

export interface LightningEventsExportResponse {
  node_id: string | null;
  items: LightningEventItem[];
  meta: { count: number; scope: "all_filtered" };
}

export type PowerAvailability = "available" | "unavailable" | "not_ready" | "stale" | "overflow";

export interface PowerLatestReading {
  timestamp_utc: string;
  bus_voltage_v: number | null;
  shunt_voltage_mv: number | null;
  current_a: number | null;
  power_w: number | null;
  energy_wh: number | null;
  conversion_ready: boolean;
  overflow: boolean;
  sensor_health: PowerSensorHealth;
  calibration_status: CalibrationStatus;
}

export interface PowerLatestResponse {
  node_id: string | null;
  availability: PowerAvailability;
  sample: PowerLatestReading | null;
  freshness: {
    last_update_utc: string | null;
    age_seconds: number | null;
    stale_after_seconds: number;
  };
}

export interface PowerHistoryPoint {
  bucket: string;
  minute_count: number;
  sample_count: number;
  ready_count: number;
  overflow_count: number;
  invalid_count: number;
  bus_voltage_avg_v: number | null;
  bus_voltage_min_v: number | null;
  bus_voltage_max_v: number | null;
  shunt_voltage_avg_mv: number | null;
  shunt_voltage_min_mv: number | null;
  shunt_voltage_max_mv: number | null;
  current_avg_a: number | null;
  current_min_a: number | null;
  current_max_a: number | null;
  power_avg_w: number | null;
  power_min_w: number | null;
  power_max_w: number | null;
  energy_wh_last: number | null;
  conversion_ready: boolean;
  overflow: boolean;
  sensor_health: PowerSensorHealth | null;
  calibration_status: CalibrationStatus | null;
  availability: PowerAvailability;
  last_sample_ts_utc: string | null;
  updated_at_utc: string | null;
}

export interface PowerHistoryResponse {
  node_id: string | null;
  interval: "1m" | "5m" | "15m" | "1h";
  from_utc: string;
  to_utc: string;
  series: PowerHistoryPoint[];
  meta: { count: number; downsampled: boolean };
}

export interface PowerMetricSummary {
  min: number | null;
  max: number | null;
  avg: number | null;
}

export interface PowerSummaryResponse {
  node_id: string | null;
  from_utc: string;
  to_utc: string;
  valid_minutes: number;
  total_minutes: number;
  metrics: {
    bus_voltage_v: PowerMetricSummary;
    shunt_voltage_mv: PowerMetricSummary;
    current_a: PowerMetricSummary;
    power_w: PowerMetricSummary;
  };
  energy_wh: { first: number | null; last: number | null; consumed: number | null };
}

export type WarningMode = "siren" | "speaker" | "both";
export type WarningSource = "manual" | "automatic" | "shadow";
export type WarningResult = "queued" | "acknowledged" | "executing" | "success" | "failed" | "stopped" | "dry_run";
export type WarningDeviceHealth = "ready" | "active" | "fault" | "unknown";
export type WarningAudioCategory = "opening" | "danger" | "test" | "closing" | "announcement";
export type WarningAudioFormat = "wav" | "mp3";
export type WarningValidationStatus = "pending" | "validated" | "rejected";
export type WarningFortMode = "whole_sequence" | "alarm_only" | "off";

export interface WarningActivationCreate {
  nodeId: string;
  idempotencyKey: string;
  mode: WarningMode;
  sirenDurationSec?: number | null;
  audioId?: string | null;
  presetId?: string | null;
  volume: number;
  reason: string;
}

export interface WarningActivationTimelineItem {
  status: WarningResult;
  message: string | null;
  reportedAt: string;
  reportedBy: string | null;
  details: Record<string, unknown> | null;
}

export interface WarningActivationItem {
  id: string;
  nodeId: string;
  mode: WarningMode;
  source: WarningSource;
  sirenDurationSec: number | null;
  audioId: string | null;
  presetId: string | null;
  volume: number;
  reason: string;
  trigger: Record<string, unknown> | null;
  result: WarningResult;
  requestedBy: string;
  requestedAt: string;
  updatedAt: string;
  cooldownUntil: string;
  stopRequestedAt: string | null;
  timeline: WarningActivationTimelineItem[];
}

export interface WarningActivationList {
  items: WarningActivationItem[];
  meta: Record<string, number | boolean>;
}

export interface WarningDeviceItem {
  health: WarningDeviceHealth;
  detail: string | null;
  updatedAt: string | null;
}

export interface WarningDevicesResponse {
  nodeId: string;
  relay: WarningDeviceItem;
  fort: WarningDeviceItem;
  speaker: WarningDeviceItem;
  soundcard: WarningDeviceItem;
  as3935: WarningDeviceItem;
}

export interface WarningDeviceHeartbeatItem {
  health: WarningDeviceHealth;
  detail: string | null;
}

export interface WarningDeviceInventory {
  relay: WarningDeviceHeartbeatItem;
  fort: WarningDeviceHeartbeatItem;
  speaker: WarningDeviceHeartbeatItem;
  soundcard: WarningDeviceHeartbeatItem;
  as3935: WarningDeviceHeartbeatItem;
}

export interface WarningDeviceHeartbeat {
  nodeId: string;
  devices: WarningDeviceInventory;
}

export interface WarningAudioItem {
  id: string;
  name: string;
  category: WarningAudioCategory;
  fileName: string;
  format: WarningAudioFormat;
  sizeBytes: number;
  durationSec: number;
  uploadedAt: string;
  active: boolean;
  sha256: string;
}

export interface WarningAudioPatch {
  name?: string | null;
  active?: boolean | null;
}

export type WarningPresetStep =
  | { kind: "fort"; state: "on" | "off" }
  | { kind: "audio"; audioId: string; durationSec: number | null }
  | { kind: "pause"; durationSec: number };

export interface WarningPresetUpdate {
  name: string;
  volume: number;
  fortMode: WarningFortMode;
  steps: WarningPresetStep[];
}

export interface WarningPresetItem extends WarningPresetUpdate {
  id: string;
  active: boolean;
  updatedAt: string;
}

export interface WarningAutoSettings {
  enabled: boolean;
  shadowMode: boolean;
  radiusKm: number;
  cooldownMin: number;
  volume: number;
  presetId: string | null;
  validationStatus: WarningValidationStatus;
}

export interface WarningCommandItem {
  requestId: string;
  nodeId: string;
  status: WarningResult;
  command: Record<string, unknown>;
  cooldownUntil: string;
}

export interface WarningCommandStatusCallback {
  callbackEventId: string;
  leaseToken: string;
  requestId: string;
  nodeId: string;
  status: WarningResult;
  message?: string | null;
  details?: Record<string, unknown> | null;
  reportedAt?: string | null;
}

export { QUERY_CONTRACT_EXAMPLES } from "./query.examples";
