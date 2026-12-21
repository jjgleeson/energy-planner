CREATE TABLE appliance_category_state (
 property_id INTEGER PRIMARY KEY REFERENCES properties(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL DEFAULT 1,
 categories TEXT NOT NULL,
 assignments TEXT NOT NULL
);
PRAGMA user_version=11;
