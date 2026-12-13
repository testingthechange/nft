-- #457: Authorize only the already installed atomic reservation function.
-- Render PostgreSQL 18 grants the installer ADMIN (but not SET) on the
-- NOLOGIN function-owner role. Temporarily permit SET inside this transaction,
-- grant function EXECUTE as its owner, then restore the original role options.
-- A failure rolls back ALL membership and privilege changes.
-- Does not enable either executor login or Macro distribution.
BEGIN;
DO $preflight$
DECLARE
  owner_name text;
  membership record;
BEGIN
 IF current_user <> 'ajine_nft_postgres_user' THEN
  RAISE EXCEPTION 'MACRO_GRANT_INSTALLER_IDENTITY_MISMATCH';
 END IF;
 SELECT pg_get_userbyid(p.proowner) INTO owner_name
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='ajine_private' AND p.proname='reserve_macro_unit'
 AND pg_get_function_identity_arguments(p.oid)='p_request text, p_source text, p_registration text, p_release uuid';
 IF owner_name IS DISTINCT FROM 'macro_reservation_writer' THEN
  RAISE EXCEPTION 'MACRO_RESERVATION_OWNER_MISMATCH';
 END IF;
 SELECT m.admin_option,m.inherit_option,m.set_option INTO membership
 FROM pg_auth_members m JOIN pg_roles member ON member.oid=m.member
 JOIN pg_roles role ON role.oid=m.roleid
 WHERE member.rolname='ajine_nft_postgres_user'
 AND role.rolname='macro_reservation_writer';
 IF NOT FOUND OR membership.admin_option IS NOT TRUE
 OR membership.inherit_option IS NOT FALSE OR membership.set_option IS NOT FALSE THEN
  RAISE EXCEPTION 'MACRO_ROLE_MEMBERSHIP_REVIEW_REQUIRED';
 END IF;
 IF (SELECT rolcanlogin FROM pg_roles WHERE rolname='macro_reservation_executor_login') IS DISTINCT FROM FALSE THEN
  RAISE EXCEPTION 'MACRO_EXECUTOR_MUST_REMAIN_NOLOGIN';
 END IF;
 IF EXISTS (SELECT 1 FROM ajine_private.macro_edition_budget
            WHERE edition_code='GLOBAL-MACRO-I' AND distribution_enabled) THEN
  RAISE EXCEPTION 'MACRO_DISTRIBUTION_MUST_BE_DISABLED';
 END IF;
END
$preflight$;

-- Change SET only; regranting ADMIN to the original grantor is forbidden.
-- Omitted ADMIN and INHERIT options retain their prior values.
-- Granting SET is temporary and transactionally reversible.
GRANT macro_reservation_writer TO ajine_nft_postgres_user
 WITH SET TRUE;
SET ROLE macro_reservation_writer;
GRANT EXECUTE ON FUNCTION
 ajine_private.reserve_macro_unit(text,text,text,uuid)
 TO macro_reservation_executor_login;
RESET ROLE;
-- Restore exactly the membership options established in the preflight.
GRANT macro_reservation_writer TO ajine_nft_postgres_user
 WITH SET FALSE;

DO $verify$
BEGIN
 IF current_user <> 'ajine_nft_postgres_user'
 OR NOT has_function_privilege(
   'macro_reservation_executor_login',
   'ajine_private.reserve_macro_unit(text,text,text,uuid)','EXECUTE')
 OR NOT EXISTS (
  SELECT 1 FROM pg_auth_members m
  JOIN pg_roles member ON member.oid=m.member
  JOIN pg_roles role ON role.oid=m.roleid
  WHERE member.rolname='ajine_nft_postgres_user'
   AND role.rolname='macro_reservation_writer'
   AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option
 ) THEN
  RAISE EXCEPTION 'MACRO_GRANT_POSTCONDITION_FAILED';
 END IF;
END
$verify$;
COMMIT;
