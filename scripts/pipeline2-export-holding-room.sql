BEGIN;
CREATE SCHEMA IF NOT EXISTS ajine_private;
CREATE TABLE IF NOT EXISTS ajine_private.export_holding_room (
 request_id uuid PRIMARY KEY REFERENCES ajine_private.export_requests(id),
 manifest jsonb NOT NULL CHECK (jsonb_typeof(manifest) = 'object' AND manifest <> '{}'::jsonb),
 status text NOT NULL DEFAULT 'pending' CHECK (status = 'pending'),
 received_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON ajine_private.export_holding_room FROM PUBLIC;
COMMIT;
