CREATE TABLE account_category_state (
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL DEFAULT 1,
 categories TEXT NOT NULL
);
PRAGMA user_version=14;
