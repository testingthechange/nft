BEGIN;
DO $$
BEGIN
 IF current_database() <> 'ajine_macro_v2_test' THEN
  RAISE EXCEPTION 'LOCAL_TEST_DATABASE_REQUIRED';
 END IF;
END $$;
GRANT SELECT ON ajine_private.mystery_release_supply,
 ajine_private.macro_root_release_identity,
 ajine_private.macro_edition_roots TO macro_test_executor;
COMMIT;
