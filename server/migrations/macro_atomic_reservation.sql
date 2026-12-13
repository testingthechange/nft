BEGIN;
-- Owner-only foundation. No application role is granted EXECUTE.
-- Preserve the existing denial trigger for all public table writes.
CREATE ROLE macro_reservation_writer NOLOGIN NOINHERIT;
GRANT USAGE ON SCHEMA ajine_private TO macro_reservation_writer;
GRANT SELECT, INSERT ON ajine_private.macro_reservations TO macro_reservation_writer;
GRANT SELECT, UPDATE(reserved_count) ON ajine_private.mystery_release_supply TO macro_reservation_writer;
GRANT SELECT ON ajine_private.macro_edition_budget TO macro_reservation_writer;
-- The existing statement-level denial trigger remains active. A transaction-local
-- privilege bypass is NOT possible; this migration intentionally does not expose
-- a writer until an audited, restricted trigger strategy is implemented.
-- Explicitly block any attempt to call an unfinished writer.
CREATE OR REPLACE FUNCTION ajine_private.reserve_macro_unit(
 p_request text,p_source text,p_registration text,p_release uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 RAISE EXCEPTION 'MACRO_RESERVATION_WRITER_NOT_READY';
END $$;
REVOKE ALL ON FUNCTION ajine_private.reserve_macro_unit(text,text,text,uuid) FROM PUBLIC;
COMMIT;
