-- The Sandbox legacy batch remains historical evidence. Never rerun it.
-- Preserve the signatures as explicit fail-closed tombstones for old callers.
CREATE OR REPLACE FUNCTION ajine_private.execute_approved_macro_batch(p_event uuid,p_source uuid,p_collection text,p_releases jsonb,p_digest text)
 RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
 RAISE EXCEPTION 'LEGACY_MACRO_DILUTION_RETIRED_USE_SERIAL_SUBMISSION';
END $$;
CREATE OR REPLACE FUNCTION ajine_private.inject_macro_batch(p_event uuid,p_source uuid,p_collection text,p_releases jsonb)
 RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
 RAISE EXCEPTION 'LEGACY_MACRO_DILUTION_RETIRED_USE_SERIAL_SUBMISSION';
END $$;
REVOKE EXECUTE ON FUNCTION ajine_private.execute_approved_macro_batch(uuid,uuid,text,jsonb,text) FROM PUBLIC,macro_prod_executor;
REVOKE EXECUTE ON FUNCTION ajine_private.inject_macro_batch(uuid,uuid,text,jsonb) FROM PUBLIC,macro_prod_executor;

-- The old controls are not used by the current serial submission path. Keep
-- their historical stored values, but make them read-only in the admin UI.
UPDATE public.directus_fields SET hidden=true,readonly=true
 WHERE collection='AJINE_Macro_Allocation_Requests' AND field IN ('scheduled_injection_at','scheduler_enabled');
