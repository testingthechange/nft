// Directus reports are projections only. Refresh after the authoritative
// journal is balanced, inside the same room transaction under both locks.
// This never calls or modifies the independent dilution operation.
export async function refreshArenaMacroReports(db){
 await db.query("SELECT pg_advisory_xact_lock(hashtextextended('ajine:macro:directus:report',0))");
 const {rows}=await db.query("SELECT collection,note FROM public.directus_collections WHERE collection IN ('Macro_Journal','Macro_Ledger')");
 if(rows.length!==2||rows.some(r=>!r.note?.startsWith('AJINE Macro report snapshot:')))throw Error('ARENA_MACRO_REPORT_SCHEMA_REQUIRED');
 await db.query("SELECT set_config('ajine.macro_report_refresh','yes',true)");
 await db.query('DELETE FROM public."Macro_Journal"');
 await db.query(`INSERT INTO public."Macro_Journal"(id,transaction_id,accounting_scope,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units,credit_units,source_reference,occurred_at,refreshed_at)
 SELECT line_ref,transaction_id,accounting_scope,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units,credit_units,source_reference,occurred_at,transaction_timestamp() FROM ajine_private.macro_official_journal`);
 await db.query('DELETE FROM public."Macro_Ledger"');
 await db.query(`INSERT INTO public."Macro_Ledger"(id,accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units,refreshed_at)
 SELECT md5(jsonb_build_array(accounting_scope,account_code,collection_code,release_ref,rarity_tier)::text),accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units,transaction_timestamp() FROM ajine_private.macro_official_ledger`);
 await db.query("SELECT set_config('ajine.macro_report_refresh','no',true)");
 const {rows:[ledger]}=await db.query(`SELECT (SELECT count(*) FROM public."Macro_Ledger")=(SELECT count(*) FROM ajine_private.macro_official_ledger)
 AND NOT EXISTS(SELECT accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units FROM ajine_private.macro_official_ledger
 EXCEPT SELECT accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units FROM public."Macro_Ledger") AS ok`);
 if(ledger?.ok!==true)throw Error('ARENA_MACRO_DIRECTUS_LEDGER_MISMATCH');
}
