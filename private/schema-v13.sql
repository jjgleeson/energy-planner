CREATE TABLE account_last_configuration (
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 configuration_id INTEGER NOT NULL REFERENCES configurations(id) ON DELETE CASCADE
);
PRAGMA user_version=13;
