BEGIN;
CREATE SCHEMA IF NOT EXISTS ajine_private;
CREATE TABLE IF NOT EXISTS ajine_private.provenance_pin_challenges (
 id text PRIMARY KEY, account_id text NOT NULL, digest text NOT NULL,
 expires_at timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 sent boolean NOT NULL DEFAULT false, consumed boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS provenance_pin_account_time ON ajine_private.provenance_pin_challenges(account_id,created_at);
CREATE TABLE IF NOT EXISTS ajine_private.provenance_sessions (
 token_hash text PRIMARY KEY, account_id text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS ajine_private.provenance_rate_limits (
 scope_hash text NOT NULL, window_start timestamptz NOT NULL, attempts integer NOT NULL CHECK(attempts>0),
 PRIMARY KEY(scope_hash,window_start)
);
REVOKE ALL ON ajine_private.provenance_pin_challenges,ajine_private.provenance_sessions,ajine_private.provenance_rate_limits FROM PUBLIC;
COMMIT;
