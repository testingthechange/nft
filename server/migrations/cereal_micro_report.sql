BEGIN;
CREATE OR REPLACE VIEW ajine_private.cereal_micro_album_counts AS
 SELECT album_id, count(DISTINCT album_copy_number) AS registered_copies
 FROM public."Abum_Registration"
 WHERE registration_status='verified' AND album_id IS NOT NULL AND album_copy_number IS NOT NULL
 GROUP BY album_id;
REVOKE ALL ON ajine_private.cereal_micro_album_counts FROM PUBLIC;
GRANT SELECT ON ajine_private.cereal_micro_album_counts TO cereal_report_reader;
COMMIT;
