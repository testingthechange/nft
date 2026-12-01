BEGIN;
CREATE SCHEMA IF NOT EXISTS ajine_private;
CREATE TABLE IF NOT EXISTS ajine_private.skin_email_challenges (
 id text PRIMARY KEY, account_id text NOT NULL, digest text NOT NULL,
 expires_at timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 0,
 sent boolean NOT NULL DEFAULT false, consumed boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS skin_challenge_account_time ON ajine_private.skin_email_challenges(account_id,created_at);
CREATE TABLE IF NOT EXISTS ajine_private.skin_email_sessions (
 token_hash text PRIMARY KEY, account_id text NOT NULL, expires_at timestamptz NOT NULL
);
COMMIT;
