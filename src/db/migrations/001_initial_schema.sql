-- Initial central schema. Telegram IDs are TEXT to avoid integer precision loss.
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_user_id TEXT NOT NULL UNIQUE,
  username TEXT,
  first_name TEXT,
  last_name TEXT,
  is_blocked INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT
);

CREATE TABLE videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  source TEXT,
  archive_channel_id TEXT NOT NULL,
  archive_message_id TEXT NOT NULL,
  telegram_file_id TEXT,
  telegram_file_unique_id TEXT,
  file_size INTEGER,
  duration_seconds INTEGER,
  width INTEGER,
  height INTEGER,
  thumbnail_key TEXT,
  part_group_id TEXT,
  part_number INTEGER,
  part_total INTEGER,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'deleted', 'hidden')),
  indexed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (archive_channel_id, archive_message_id)
);

CREATE INDEX idx_videos_status_indexed ON videos(status, indexed_at DESC);
CREATE INDEX idx_videos_source_status ON videos(source, status);
CREATE INDEX idx_videos_part_group ON videos(part_group_id, part_number);

CREATE VIRTUAL TABLE videos_fts USING fts5(
  title, source, content='videos', content_rowid='id'
);

CREATE TRIGGER videos_ai AFTER INSERT ON videos BEGIN
  INSERT INTO videos_fts(rowid, title, source)
  VALUES (new.id, new.title, COALESCE(new.source, ''));
END;

CREATE TRIGGER videos_ad AFTER DELETE ON videos BEGIN
  INSERT INTO videos_fts(videos_fts, rowid, title, source)
  VALUES ('delete', old.id, old.title, COALESCE(old.source, ''));
END;

CREATE TRIGGER videos_au AFTER UPDATE OF title, source ON videos BEGIN
  INSERT INTO videos_fts(videos_fts, rowid, title, source)
  VALUES ('delete', old.id, old.title, COALESCE(old.source, ''));
  INSERT INTO videos_fts(rowid, title, source)
  VALUES (new.id, new.title, COALESCE(new.source, ''));
END;

CREATE TABLE delivery_bots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bot_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'unconfigured'
    CHECK (status IN ('unconfigured', 'online', 'offline', 'paused', 'error')),
  capacity INTEGER NOT NULL DEFAULT 1 CHECK (capacity > 0),
  active_jobs INTEGER NOT NULL DEFAULT 0 CHECK (active_jobs >= 0),
  last_heartbeat_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE admin_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_telegram_user_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX idx_audit_created_at ON admin_audit_logs(created_at DESC);
