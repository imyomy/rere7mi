CREATE TABLE IF NOT EXISTS sync_blobs (
  sync_id TEXT PRIMARY KEY,
  auth_hash TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  ciphertext TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  last_accessed_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_blobs_last_accessed ON sync_blobs(last_accessed_at);
