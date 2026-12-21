CREATE TABLE measurement_datasets (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
 name TEXT NOT NULL, year INTEGER NOT NULL CHECK(year BETWEEN 1900 AND 2200),
 readings TEXT NOT NULL, baseline REAL,
 revision INTEGER NOT NULL DEFAULT 1,
 modified_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(property_id,name)
);
CREATE TABLE remote_devices (
 id TEXT PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
 name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL, last_seen INTEGER, revoked_at INTEGER
);
CREATE UNIQUE INDEX remote_active ON remote_devices(property_id) WHERE revoked_at IS NULL;
CREATE TABLE remote_samples (
 device_id TEXT NOT NULL REFERENCES remote_devices(id) ON DELETE CASCADE,
 slot INTEGER NOT NULL, t INTEGER NOT NULL, power_w REAL,
 power_l1_w REAL, current_l1_a REAL, voltage_l1_v REAL,
 power_l2_w REAL, current_l2_a REAL, voltage_l2_v REAL,
 power_l3_w REAL, current_l3_a REAL, voltage_l3_v REAL,
 energy_import_kwh REAL, energy_export_kwh REAL,
 PRIMARY KEY(device_id,slot)
) WITHOUT ROWID;
CREATE INDEX remote_retention ON remote_samples(slot);
CREATE TABLE remote_maintenance (id INTEGER PRIMARY KEY CHECK(id=1), last_run INTEGER NOT NULL);
PRAGMA user_version=10;
