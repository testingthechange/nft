import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(a=>a!=='--apply')||(apply&&process.env.AJINE_CONFIRM_RETIRE_LEGACY_MACRO_DILUTION!=='YES'))throw Error('LEGACY_DILUTION_RETIRE_CONFIRMATION_REQUIRED');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!connectionString)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:30000});
const read=async(sql,args=[]) => (await db.query(sql,args)).rows;
async function snapshot(){
 return (await read(`SELECT
 (SELECT count(*)::int FROM ajine_private.macro_dilution_batches) AS legacy_batches,
 (SELECT count(*)::int FROM public."Dilution_Serial_Log") AS serial_rows,
 (SELECT count(*)::int FROM public."AJINE_Macro_Allocation_Requests") AS requests,
 (SELECT count(*)::int FROM ajine_private.macro_official_journal) AS journal_rows,
 (SELECT coalesce(sum(net_units),0)::text FROM ajine_private.macro_official_ledger WHERE accounting_scope='collection1_serial_inventory' AND account_code='INVENTORY_ASSET') AS stock`))[0];
}
async function status(){
 return (await read(`SELECT
 (SELECT count(*)::int FROM public."AJINE_Macro_Allocation_Requests" WHERE scheduler_enabled IS TRUE) AS scheduled,
 (SELECT count(*)::int FROM ajine_private.macro_allocation_approvals a WHERE NOT EXISTS(SELECT 1 FROM ajine_private.macro_dilution_batches b WHERE b.event_id=a.event_id)) AS unused_approvals,
 to_regclass('ajine_private.dilution_artwork_snapshots') IS NOT NULL AND position('SERIAL_DILUTION_LIVE_REQUEST_NOT_CONFIRMED' IN pg_get_functiondef('ajine_private.block_dilution_serial_commit()'::regprocedure))>0 AS serial_guard,
 (SELECT count(*)::int FROM pg_proc p WHERE p.oid IN ('ajine_private.inject_macro_batch(uuid,uuid,text,jsonb)'::regprocedure,'ajine_private.execute_approved_macro_batch(uuid,uuid,text,jsonb,text)'::regprocedure) AND p.prosrc LIKE '%LEGACY_MACRO_DILUTION_RETIRED_USE_SERIAL_SUBMISSION%' AND NOT p.prosecdef) AS retired_functions,
 NOT has_function_privilege('macro_prod_executor','ajine_private.execute_approved_macro_batch(uuid,uuid,text,jsonb,text)','EXECUTE') AND NOT has_function_privilege('macro_prod_executor','ajine_private.inject_macro_batch(uuid,uuid,text,jsonb)','EXECUTE') AS retired_executor,
 (SELECT count(*)::int FROM public.directus_fields WHERE collection='AJINE_Macro_Allocation_Requests' AND field IN ('scheduled_injection_at','scheduler_enabled') AND hidden AND readonly) AS retired_fields`))[0];
}
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await read('SELECT current_database() AS n'))[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply){
  await db.query("SET LOCAL lock_timeout='5s'");
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  await db.query('LOCK TABLE public."AJINE_Macro_Allocation_Requests",ajine_private.macro_allocation_approvals,ajine_private.macro_dilution_batches IN SHARE ROW EXCLUSIVE MODE');
 }
 const before=await snapshot(),prior=await status();
 if(prior.scheduled!==0||prior.unused_approvals!==0||prior.serial_guard!==true)throw Error('LEGACY_DILUTION_RETIRE_REVIEW_REQUIRED');
 if(apply)await db.query(await readFile(new URL('../server/migrations/retire_legacy_macro_dilution.sql',import.meta.url),'utf8'));
 const after=await status();
 if(apply&&(after.retired_functions!==2||!after.retired_executor||after.retired_fields!==2||!after.serial_guard))throw Error('LEGACY_DILUTION_RETIRE_READBACK_FAILED');
 if(!isDeepStrictEqual(before,await snapshot()))throw Error('LEGACY_DILUTION_HISTORY_CHANGED');
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,legacyScheduledRequests:after.scheduled,unusedLegacyApprovals:after.unused_approvals,legacyFunctionsRetired:after.retired_functions,legacyExecutorBlocked:after.retired_executor,obsoleteSchedulerFieldsHidden:after.retired_fields,serialGuard:after.serial_guard,history:before,inventoryChanged:false,journalChanged:false,requestChanged:false,serialsChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
