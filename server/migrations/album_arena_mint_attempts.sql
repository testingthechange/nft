BEGIN;
CREATE SCHEMA IF NOT EXISTS ajine_private;
CREATE TABLE IF NOT EXISTS ajine_private.album_arena_mint_attempts (
 registration_id text PRIMARY KEY,
 album_id text NOT NULL,
 copy_number text NOT NULL,
 status text NOT NULL CHECK(status IN ('started','stored','reconciliation_required')),
 transaction_hash text,
 token_id text,
 started_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(album_id,copy_number)
);
COMMIT;
