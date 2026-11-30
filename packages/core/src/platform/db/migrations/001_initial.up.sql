-- People who signed in through Basebox, keyed on the Basebox user id.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Sessions Basebox confirmed, kept by the SHA-256 of their id until they expire.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  checked_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX idx_sessions_expires_at ON sessions (expires_at);

-- Email templates: one TSX module each, with the variables it takes.
CREATE TABLE templates (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(12)))),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  from_address TEXT,
  source TEXT NOT NULL,
  variables TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- API keys. Only the SHA-256 of a key is kept.
CREATE TABLE api_keys (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(12)))),
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  rotated_at INTEGER,
  last_used_at INTEGER
);

-- The send log. Message bodies are not kept.
CREATE TABLE emails (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(12)))),
  api_key_id TEXT REFERENCES api_keys (id) ON DELETE SET NULL,
  api_key_name TEXT,
  sent_by TEXT,
  template_slug TEXT,
  from_address TEXT NOT NULL,
  recipients TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  error TEXT,
  message_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_emails_created_at ON emails (created_at);
CREATE INDEX idx_emails_api_key_id ON emails (api_key_id);
