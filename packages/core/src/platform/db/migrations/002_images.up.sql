-- The image gallery: files in storage that templates point at. A row is pending
-- until its file is confirmed to be there.
CREATE TABLE images (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(12)))),
  url TEXT NOT NULL UNIQUE,
  asset_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  width INTEGER,
  height INTEGER,
  alt TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'ready')),
  uploaded_by TEXT NOT NULL,
  uploader_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_images_created_at ON images (created_at);
