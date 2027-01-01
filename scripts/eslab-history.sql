-- Private record survives removal of the account's collectible display.
BEGIN;
ALTER TABLE ajine_private.export_requests ADD COLUMN IF NOT EXISTS exported_at timestamptz
  CHECK (exported_at IS NULL OR (package_ready_at IS NOT NULL AND package_sha256 IS NOT NULL
    AND exported_at >= package_ready_at AND status = 'pending'));
CREATE OR REPLACE VIEW ajine_private.eslab_export_history AS
 SELECT id AS export_id, created_at AS requested_at, package_ready_at AS prepared_at,
        exported_at, ownership_record_id, registration_id, copy_number, network,
        contract_address, token_id, package_sha256,
        CASE WHEN exported_at IS NOT NULL THEN 'exported' ELSE package_status END AS status
 FROM ajine_private.export_requests;
REVOKE ALL ON ajine_private.eslab_export_history FROM PUBLIC;
COMMIT;
