BEGIN;
CREATE SCHEMA IF NOT EXISTS ajine_private;
CREATE TABLE IF NOT EXISTS ajine_private.export_requests (
 id uuid PRIMARY KEY,
 agreement_id uuid NOT NULL,
 registration_id text NOT NULL,
 copy_number text NOT NULL,
 network text NOT NULL CHECK (network = 'polygon-amoy'),
 contract_address text NOT NULL CHECK (contract_address ~ '^0x[0-9a-f]{40}$'),
 token_id text NOT NULL CHECK (token_id ~ '^[1-9][0-9]*$'),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT now(),
 withdrawn_at timestamptz,
 CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS export_requests_one_pending_asset
 ON ajine_private.export_requests(network,contract_address,token_id)
 WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS export_requests_agreement_history
 ON ajine_private.export_requests(agreement_id,created_at);
REVOKE ALL ON ajine_private.export_requests FROM PUBLIC;
COMMIT;
