BEGIN;
CREATE TABLE IF NOT EXISTS ajine_private.standard_gathering_ping_receipts (
 registration_id text PRIMARY KEY,
 copy_number text NOT NULL,
 assignment_ref text NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 CHECK (assignment_ref LIKE 'TEST-ONLY-%')
);
CREATE OR REPLACE VIEW ajine_private.cereal_standard_gathering_ping AS
 SELECT registration_id,copy_number,assignment_ref,recorded_at,
 1 AS requested,1 AS returned,true AS package_preview_ready,
 false AS nft_pushed,0 AS live_inventory_deduction,true AS test_only
 FROM ajine_private.standard_gathering_ping_receipts;
REVOKE ALL ON ajine_private.standard_gathering_ping_receipts,ajine_private.cereal_standard_gathering_ping FROM PUBLIC;
GRANT SELECT ON ajine_private.cereal_standard_gathering_ping TO cereal_report_reader;
COMMIT;
