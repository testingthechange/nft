-- #463: Stage a dedicated, non-login original/second-chance award writer.
-- Prerequisite: apply server/migrations/macro_award_policy.sql first.
-- This migration does not seed/enable policy, enable distribution or process
-- awards. Credentials and LOGIN must be provisioned by a separate audited step.
BEGIN;
DO $preflight$
BEGIN
 IF current_user <> 'ajine_nft_postgres_user' THEN
  RAISE EXCEPTION 'MACRO_AWARD_INSTALLER_IDENTITY_MISMATCH';
 END IF;
 IF to_regclass('ajine_private.macro_award_policies') IS NULL
 OR to_regclass('ajine_private.macro_award_decisions') IS NULL
 OR to_regclass('public."Abum_Registration"') IS NULL THEN
  RAISE EXCEPTION 'MACRO_AWARD_POLICY_MIGRATION_REQUIRED';
 END IF;
 IF NOT EXISTS (
  SELECT 1 FROM information_schema.columns
  WHERE table_schema='ajine_private' AND table_name='macro_award_decisions'
  AND column_name='policy_version' AND is_nullable='NO'
 ) THEN
  RAISE EXCEPTION 'MACRO_AWARD_POLICY_VERSION_REQUIRED';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='macro_award_writer_login') THEN
  RAISE EXCEPTION 'MACRO_AWARD_WRITER_ALREADY_EXISTS_REVIEW_MANUALLY';
 END IF;
 IF EXISTS (SELECT 1 FROM ajine_private.macro_award_policies WHERE enabled)
 OR EXISTS (SELECT 1 FROM ajine_private.macro_edition_budget
             WHERE edition_code='GLOBAL-MACRO-I' AND distribution_enabled) THEN
  RAISE EXCEPTION 'MACRO_AWARD_ACTIVATION_MUST_REMAIN_DISABLED';
 END IF;
END
$preflight$;

CREATE ROLE macro_award_writer_login NOLOGIN NOINHERIT
 NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;

GRANT USAGE ON SCHEMA ajine_private TO macro_award_writer_login;
GRANT USAGE ON SCHEMA public TO macro_award_writer_login;

-- Read-only authority for verified registration, approved policies and budget.
GRANT SELECT (registration_id,album_id,album_copy_number,registration_status)
 ON public."Abum_Registration" TO macro_award_writer_login;
GRANT SELECT ON ajine_private.macro_edition_budget TO macro_award_writer_login;
GRANT SELECT ON ajine_private.macro_award_policies TO macro_award_writer_login;

-- Existing decisions can be replayed; only new decision rows can be inserted.
-- There is deliberately no UPDATE, DELETE, TRUNCATE or policy modification.
GRANT SELECT ON ajine_private.macro_award_decisions TO macro_award_writer_login;
GRANT INSERT (
 registration_id,album_id,copy_number,generator_source,won,rarity_tier,
 policy_version,original_decision_id
) ON ajine_private.macro_award_decisions TO macro_award_writer_login;

DO $verify$
BEGIN
 IF (SELECT rolcanlogin FROM pg_roles WHERE rolname='macro_award_writer_login') IS DISTINCT FROM FALSE
 OR NOT has_table_privilege('macro_award_writer_login',
    'ajine_private.macro_award_decisions','SELECT')
 OR has_table_privilege('macro_award_writer_login',
    'ajine_private.macro_award_decisions','UPDATE')
 OR has_table_privilege('macro_award_writer_login',
    'ajine_private.macro_award_decisions','DELETE')
 OR has_table_privilege('macro_award_writer_login',
    'ajine_private.macro_award_policies','UPDATE')
 OR has_table_privilege('macro_award_writer_login',
    'ajine_private.macro_award_policies','INSERT') THEN
  RAISE EXCEPTION 'MACRO_AWARD_WRITER_GRANT_VERIFICATION_FAILED';
 END IF;
END
$verify$;
COMMIT;
