-- #459: Remove only the redundant self-issued role grant created by #458.
-- Preserve the managed-postgres grant (grantor postgres, ADMIN true,
-- INHERIT false, SET false). Never revoke all grants for this membership.
BEGIN;
DO $preflight$
DECLARE managed_count integer;
DECLARE self_count integer;
DECLARE unexpected_count integer;
BEGIN
 IF current_user <> 'ajine_nft_postgres_user' THEN
  RAISE EXCEPTION 'MACRO_ROLE_RECONCILE_INSTALLER_MISMATCH';
 END IF;
 SELECT count(*) FILTER (WHERE grantor.rolname='postgres'
     AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option),
    count(*) FILTER (WHERE grantor.rolname='ajine_nft_postgres_user'
     AND NOT m.admin_option AND m.inherit_option AND NOT m.set_option),
    count(*) FILTER (WHERE NOT (
     (grantor.rolname='postgres' AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)
     OR (grantor.rolname='ajine_nft_postgres_user' AND NOT m.admin_option AND m.inherit_option AND NOT m.set_option)))
 INTO managed_count,self_count,unexpected_count
 FROM pg_auth_members m
 JOIN pg_roles member ON member.oid=m.member
 JOIN pg_roles role ON role.oid=m.roleid
 JOIN pg_roles grantor ON grantor.oid=m.grantor
 WHERE member.rolname='ajine_nft_postgres_user'
   AND role.rolname='macro_reservation_writer';
 IF managed_count<>1 OR self_count<>1 OR unexpected_count<>0 THEN
  RAISE EXCEPTION 'MACRO_ROLE_GRANTS_UNEXPECTED_REVIEW_MANUALLY managed %, self %, unexpected %',
    managed_count,self_count,unexpected_count;
 END IF;
 IF NOT has_function_privilege('macro_reservation_executor_login',
   'ajine_private.reserve_macro_unit(text,text,text,uuid)','EXECUTE') THEN
  RAISE EXCEPTION 'MACRO_EXECUTOR_RESERVATION_GRANT_MISSING';
 END IF;
 IF EXISTS (SELECT 1 FROM ajine_private.macro_edition_budget
            WHERE edition_code='GLOBAL-MACRO-I' AND distribution_enabled) THEN
  RAISE EXCEPTION 'MACRO_DISTRIBUTION_ACTIVE_REVIEW_MANUALLY';
 END IF;
END
$preflight$;

-- PostgreSQL 18 supports restricting role revocation to the exact grantor.
-- RESTRICT prevents dependent grant chains from being silently removed.
REVOKE macro_reservation_writer FROM ajine_nft_postgres_user
 GRANTED BY ajine_nft_postgres_user RESTRICT;

DO $verify$
BEGIN
 IF (SELECT count(*) FROM pg_auth_members m
     JOIN pg_roles member ON member.oid=m.member
     JOIN pg_roles role ON role.oid=m.roleid
     WHERE member.rolname='ajine_nft_postgres_user'
       AND role.rolname='macro_reservation_writer')<>1
 OR NOT EXISTS (
  SELECT 1 FROM pg_auth_members m
  JOIN pg_roles member ON member.oid=m.member
  JOIN pg_roles role ON role.oid=m.roleid
  JOIN pg_roles grantor ON grantor.oid=m.grantor
  WHERE member.rolname='ajine_nft_postgres_user'
   AND role.rolname='macro_reservation_writer'
   AND grantor.rolname='postgres'
   AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option
 )
 OR NOT has_function_privilege('macro_reservation_executor_login',
   'ajine_private.reserve_macro_unit(text,text,text,uuid)','EXECUTE') THEN
  RAISE EXCEPTION 'MACRO_ROLE_RECONCILE_POSTCHECK_FAILED';
 END IF;
END
$verify$;
COMMIT;
