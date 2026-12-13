BEGIN;
CREATE ROLE macro_award_writer_login NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA ajine_private,public TO macro_award_writer_login;
GRANT SELECT ON ajine_private.macro_award_decisions,ajine_private.macro_award_policies TO macro_award_writer_login;
GRANT SELECT(edition_code,distribution_enabled) ON ajine_private.macro_edition_budget TO macro_award_writer_login;
GRANT SELECT(registration_id,album_id,album_copy_number,registration_status) ON public."Abum_Registration" TO macro_award_writer_login;
-- INSERT intentionally withheld until trusted runtime and policy approval are verified.
COMMIT;
