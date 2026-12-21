CREATE TABLE property_appliances (
 property_id INTEGER PRIMARY KEY REFERENCES properties(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL DEFAULT 1,
 items TEXT NOT NULL
);
PRAGMA user_version=12;
