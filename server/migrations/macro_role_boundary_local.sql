BEGIN;
DO $$
BEGIN
 IF current_database() <> 'ajine_macro_v2_test' THEN
  RAISE EXCEPTION 'LOCAL_TEST_DATABASE_REQUIRED';
 END IF;
END $$;
CREATE ROLE macro_test_approver NOLOGIN NOINHERIT;
CREATE ROLE macro_test_executor NOLOGIN NOINHERIT;
GRANT USAGE ON SCHEMA ajine_private TO macro_test_approver,macro_test_executor;
GRANT SELECT,INSERT ON ajine_private.macro_allocation_approvals TO macro_test_approver;
GRANT SELECT ON ajine_private.macro_allocation_approvals TO macro_test_executor;
CREATE FUNCTION ajine_private.execute_approved_macro_batch(p_event uuid,p_source uuid,p_collection text,p_releases jsonb,p_digest text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF NOT EXISTS (
 SELECT 1 FROM ajine_private.macro_allocation_approvals a
 WHERE a.event_id=p_event AND a.source_release=p_source
 AND a.collection_code=p_collection AND a.releases=p_releases
 AND a.blueprint_digest=p_digest
 ) THEN RAISE EXCEPTION 'TRUSTED_APPROVAL_MISMATCH'; END IF;
 RETURN ajine_private.inject_macro_batch(p_event,p_source,p_collection,p_releases);
END $$;
REVOKE ALL ON FUNCTION ajine_private.execute_approved_macro_batch(uuid,uuid,text,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ajine_private.execute_approved_macro_batch(uuid,uuid,text,jsonb,text) TO macro_test_executor;
DO $$
BEGIN
 IF has_table_privilege('macro_test_executor','ajine_private.macro_allocation_approvals','INSERT')
 OR has_table_privilege('macro_test_executor','ajine_private.macro_dilution_transfers','INSERT')
 OR has_table_privilege('macro_test_executor','ajine_private.macro_dilution_batches','INSERT')
 OR has_table_privilege('macro_test_executor','ajine_private.mystery_release_supply','UPDATE')
 OR has_function_privilege('macro_test_executor','ajine_private.inject_macro_batch(uuid,uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('macro_test_approver','ajine_private.execute_approved_macro_batch(uuid,uuid,text,jsonb,text)','EXECUTE')
 THEN RAISE EXCEPTION 'ROLE_BOUNDARY_FAILED'; END IF;
END $$;
COMMIT;
