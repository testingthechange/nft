-- #456: Stage dedicated executor identities without opening live distribution.
-- Both roles are deliberately NOLOGIN, no passwords, no memberships in the
-- privileged macro_reservation_writer role. Activate only after separate audit.
BEGIN;
DO $check$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN
   ('macro_reservation_executor_login','macro_handoff_executor_login')) THEN
   RAISE EXCEPTION 'MACRO_EXECUTOR_ROLES_ALREADY_EXIST_REVIEW_MANUALLY';
 END IF;
 IF to_regprocedure('ajine_private.reserve_macro_unit(text,text,text,uuid)') IS NULL
 OR to_regprocedure('ajine_private.confirm_macro_unit(uuid)') IS NULL
 OR to_regclass('ajine_private.macro_original_mint_handoffs') IS NULL THEN
  RAISE EXCEPTION 'MACRO_EXECUTOR_PRECONDITIONS_MISSING';
 END IF;
END $check$;

CREATE ROLE macro_reservation_executor_login NOLOGIN NOINHERIT
 NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE macro_handoff_executor_login NOLOGIN NOINHERIT
 NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

GRANT USAGE ON SCHEMA ajine_private TO macro_reservation_executor_login;
GRANT USAGE ON SCHEMA ajine_private TO macro_handoff_executor_login;

-- Reading a reservation is necessary for safe retry and reconciliation.
GRANT SELECT ON ajine_private.macro_reservations TO macro_reservation_executor_login;

-- Confirmation is SECURITY DEFINER and independently checks reservation state,
-- supply and active edition. The new login has no direct UPDATE/INSERT rights.
GRANT EXECUTE ON FUNCTION ajine_private.confirm_macro_unit(uuid)
 TO macro_reservation_executor_login;

-- Handoff worker may lock/select a queued registration and mark it completed
-- only through the application's verified-confirmation UPDATE predicate.
GRANT SELECT ON ajine_private.macro_original_mint_handoffs
 TO macro_handoff_executor_login;
GRANT UPDATE(state,updated_at) ON ajine_private.macro_original_mint_handoffs
 TO macro_handoff_executor_login;
GRANT SELECT ON ajine_private.macro_reservations
 TO macro_handoff_executor_login;

-- Critical: reserve_macro_unit is owned by macro_reservation_writer, not the
-- installer. Its EXECUTE grant must be issued separately by its function owner
-- or a verified administrator with authority. Never grant writer-role membership
-- to bypass the restriction.
-- No LOGIN enabled; no executor credentials; no workers started.
COMMIT;
