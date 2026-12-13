-- Durable, idempotent post-mint handoff. No Macro reservations or inventory writes.
BEGIN;
CREATE TABLE IF NOT EXISTS ajine_private.macro_original_mint_handoffs (
 registration_id text PRIMARY KEY,
 album_id text NOT NULL,
 copy_number text NOT NULL,
 purchase_mode text NOT NULL CHECK (purchase_mode IN ('standard','arena')),
 state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','processing','completed','held')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT macro_handoff_identity_nonblank CHECK (length(btrim(registration_id))>0 AND length(btrim(album_id))>0 AND length(btrim(copy_number))>0)
);
REVOKE ALL ON ajine_private.macro_original_mint_handoffs FROM PUBLIC;
-- Existing NFT mint-worker DB principal holds the schema; runtime access must
-- be explicitly reviewed if a distinct least-privilege login is introduced.
COMMIT;
