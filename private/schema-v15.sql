CREATE TABLE IF NOT EXISTS remote_hourly (
 device_id TEXT NOT NULL REFERENCES remote_devices(id) ON DELETE CASCADE,
 hour_start INTEGER NOT NULL,
 last_t INTEGER NOT NULL,
 last_kwh REAL NOT NULL,
 min_kwh REAL NOT NULL,
 max_kwh REAL NOT NULL,
 PRIMARY KEY(device_id,hour_start)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS remote_hourly_retention ON remote_hourly(hour_start);
INSERT OR IGNORE INTO remote_hourly(device_id,hour_start,last_t,last_kwh,min_kwh,max_kwh)
SELECT g.device_id,g.hour_start,s.t,s.energy_import_kwh,g.min_kwh,g.max_kwh
FROM (
 SELECT device_id,(slot/360)*3600 AS hour_start,MAX(slot) AS last_slot,
 MIN(energy_import_kwh) AS min_kwh,MAX(energy_import_kwh) AS max_kwh
 FROM remote_samples WHERE energy_import_kwh IS NOT NULL GROUP BY device_id,slot/360
) g JOIN remote_samples s ON s.device_id=g.device_id AND s.slot=g.last_slot;
PRAGMA user_version=15;
