-- Apply on the NFT database after pipeline2-export-requests and pipeline2-export-holding-room.
BEGIN;
ALTER TABLE ajine_private.export_requests
  ADD COLUMN IF NOT EXISTS ownership_record_id text,
  ADD COLUMN IF NOT EXISTS package_ready_at timestamptz,
  ADD COLUMN IF NOT EXISTS package_sha256 text CHECK (package_sha256 ~ '^[0-9a-f]{64}$');
-- Keep the existing pending/withdrawn authorization lifecycle independent of file readiness.
ALTER TABLE ajine_private.export_requests ADD COLUMN IF NOT EXISTS package_status text
  GENERATED ALWAYS AS (CASE WHEN status='withdrawn' THEN 'withdrawn'
    WHEN package_ready_at IS NOT NULL AND package_sha256 IS NOT NULL THEN 'ready'
    ELSE 'pending' END) STORED;
CREATE TABLE IF NOT EXISTS ajine_private.eslab_album_fronts (
  album_id text NOT NULL, manifest_record_id text NOT NULL,
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  artwork_sha256 text NOT NULL CHECK (artwork_sha256 ~ '^[0-9a-f]{64}$'),
  artwork bytea NOT NULL CHECK (octet_length(artwork) BETWEEN 1 AND 2250000),
  approved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (album_id,manifest_record_id)
);
REVOKE ALL ON ajine_private.eslab_album_fronts FROM PUBLIC;
COMMIT;
