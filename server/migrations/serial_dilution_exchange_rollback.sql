-- Permit the real exchange to be exercised in a transaction only. The deferred
-- constraint deliberately rejects every commit involving new lineage until print consumers support it.
CREATE OR REPLACE FUNCTION ajine_private.guard_dilution_serial_log() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' AND current_setting('ajine.serial_dilution_rollback',true)='yes' THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'DILUTION_SERIAL_LOG_EXECUTION_DISABLED';
END $$;
REVOKE ALL ON FUNCTION ajine_private.guard_dilution_serial_log() FROM PUBLIC;
CREATE OR REPLACE FUNCTION ajine_private.block_dilution_serial_commit() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SERIAL_DILUTION_COMMIT_DISABLED'; END $$;
REVOKE ALL ON FUNCTION ajine_private.block_dilution_serial_commit() FROM PUBLIC;
DROP TRIGGER IF EXISTS dilution_serial_commit_disabled ON public."Dilution_Serial_Log";
CREATE CONSTRAINT TRIGGER dilution_serial_commit_disabled AFTER INSERT ON public."Dilution_Serial_Log"
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ajine_private.block_dilution_serial_commit();
