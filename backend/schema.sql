PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('admin','operator')),
 password TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,
 mustChangePassword INTEGER NOT NULL, lastLogin INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS single_admin ON users(role) WHERE role='admin';
CREATE TABLE IF NOT EXISTS sessions (
 tokenHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_user ON sessions(userId);
CREATE TABLE IF NOT EXISTS workspaces (
 userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL, document TEXT NOT NULL CHECK(json_valid(document))
);
CREATE TABLE IF NOT EXISTS login_history (
 id INTEGER PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 loggedAt INTEGER NOT NULL
);
