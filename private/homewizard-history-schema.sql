ALTER TABLE hw_connections ADD COLUMN history_from INTEGER CHECK(history_from IS NULL OR history_from>=0);
ALTER TABLE hw_pairing ADD COLUMN history_from INTEGER CHECK(history_from IS NULL OR history_from>=0);
PRAGMA user_version=9;
