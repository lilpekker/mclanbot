CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id TEXT PRIMARY KEY,
  prefix TEXT NOT NULL DEFAULT '!',
  admin_role_id TEXT,
  staff_role_ids TEXT NOT NULL DEFAULT '[]',
  log_category_id TEXT,
  welcome_channel_id TEXT,
  goodbye_channel_id TEXT,
  welcome_template TEXT,
  goodbye_template TEXT,
  auto_role_id TEXT,
  ticket_category_id TEXT,
  ticket_panel_channel_id TEXT,
  ticket_panel_message_id TEXT,
  voice_rules TEXT NOT NULL DEFAULT '{"excludeAfk":true,"minSessionSec":60,"countSelfMute":false,"countSelfDeaf":false}',
  warn_escalation TEXT NOT NULL DEFAULT '[{"warns":3,"durationMs":3600000},{"warns":5,"durationMs":86400000}]',
  attachment_retention_days INTEGER NOT NULL DEFAULT 30,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS log_channels (
  guild_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, kind)
);

CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  type TEXT NOT NULL,
  target_id TEXT,
  actor_id TEXT NOT NULL,
  reason TEXT,
  duration_ms INTEGER,
  expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  channel_id TEXT,
  message_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cases_target ON cases(guild_id, target_id, created_at DESC);

CREATE TABLE IF NOT EXISTS warnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL REFERENCES cases(id),
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  reason TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_warns_user ON warnings(guild_id, user_id, active);

CREATE TABLE IF NOT EXISTS ticket_types (
  guild_id TEXT NOT NULL,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  emoji TEXT,
  description TEXT,
  staff_role_id TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, key)
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL,
  type TEXT NOT NULL,
  subject TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  claimed_by TEXT,
  last_activity_at INTEGER NOT NULL,
  inactivity_warned_at INTEGER,
  created_at INTEGER NOT NULL,
  closed_at INTEGER,
  closed_by TEXT,
  close_reason TEXT,
  transcript_path TEXT
);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(guild_id, status);

CREATE TABLE IF NOT EXISTS voice_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  left_at INTEGER,
  seconds INTEGER,
  stale INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_voice_lookup ON voice_sessions(guild_id, user_id, joined_at);
CREATE INDEX IF NOT EXISTS idx_voice_open ON voice_sessions(guild_id, left_at);

CREATE TABLE IF NOT EXISTS channel_locks (
  channel_id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  prev_overwrites TEXT NOT NULL,
  locked_by TEXT NOT NULL,
  locked_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_markers (
  marker TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
