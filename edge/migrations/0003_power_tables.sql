CREATE TABLE IF NOT EXISTS power_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts_pi_utc TEXT NOT NULL,
  source TEXT, device TEXT, sensor TEXT,
  bus_voltage_v REAL, shunt_voltage_mv REAL, current_a REAL, power_w REAL,
  energy_wh REAL,
  conversion_ready INTEGER NOT NULL,
  overflow INTEGER NOT NULL,
  sensor_health TEXT NOT NULL,
  calibration_status TEXT NOT NULL,
  created_at_utc TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS power_minute_summary (
  minute_utc TEXT NOT NULL, source TEXT NOT NULL, device TEXT NOT NULL,
  sample_count INTEGER, ready_count INTEGER, overflow_count INTEGER, invalid_count INTEGER,
  bus_voltage_avg_v REAL, bus_voltage_min_v REAL, bus_voltage_max_v REAL,
  shunt_voltage_avg_mv REAL, shunt_voltage_min_mv REAL, shunt_voltage_max_mv REAL,
  current_avg_a REAL, current_min_a REAL, current_max_a REAL,
  power_avg_w REAL, power_min_w REAL, power_max_w REAL, energy_wh_last REAL,
  conversion_ready INTEGER NOT NULL, overflow INTEGER NOT NULL,
  sensor_health TEXT NOT NULL, calibration_status TEXT NOT NULL,
  last_sample_ts_utc TEXT, updated_at_utc TEXT NOT NULL, change_seq INTEGER,
  PRIMARY KEY (minute_utc, source, device)
);

CREATE INDEX IF NOT EXISTS idx_power_samples_ts ON power_samples(ts_pi_utc);
CREATE INDEX IF NOT EXISTS idx_power_summary_change_seq ON power_minute_summary(change_seq);
INSERT OR IGNORE INTO change_seq_counter(table_name, value) VALUES ('power_minute_summary', 0);

CREATE TRIGGER IF NOT EXISTS pms_change_seq_ins AFTER INSERT ON power_minute_summary
BEGIN
  UPDATE change_seq_counter SET value=value+1 WHERE table_name='power_minute_summary';
  UPDATE power_minute_summary SET change_seq=(SELECT value FROM change_seq_counter WHERE table_name='power_minute_summary') WHERE rowid=NEW.rowid;
END;

CREATE TRIGGER IF NOT EXISTS pms_change_seq_upd AFTER UPDATE ON power_minute_summary
WHEN NEW.change_seq IS OLD.change_seq
BEGIN
  UPDATE change_seq_counter SET value=value+1 WHERE table_name='power_minute_summary';
  UPDATE power_minute_summary SET change_seq=(SELECT value FROM change_seq_counter WHERE table_name='power_minute_summary') WHERE rowid=NEW.rowid;
END;