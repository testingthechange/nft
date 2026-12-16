import pg from 'pg';
import {readFile} from 'node:fs/promises';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_SERIAL_DILUTION_LINEAGE!=='YES'))throw Error('SERIAL_DILUTION_LINEAGE_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const prior=(await db.query(`SELECT to_regclass('public."Dilution_Serial_Log"') IS NOT NULL AS present,
  (SELECT note FROM public.directus_collections WHERE collection='Dilution_Serial_Log') AS note,
  EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='macro_serial_dilution_submission_guard' AND tgrelid='public."AJINE_Macro_Allocation_Requests"'::regclass) AS submission_guard`)).rows[0];
 if(!prior.submission_guard||prior.present!==Boolean(prior.note?.startsWith('AJINE serial dilution lineage:'))||(!prior.present&&prior.note!=null))throw Error('LINEAGE_SCHEMA_OR_SUBMISSION_GUARD_CONFLICT');
 const perms=(await db.query("SELECT count(*)::int AS n FROM public.directus_permissions WHERE collection IN ('*','Dilution_Serial_Log','AJINE_Macro_Allocation_Requests')")).rows[0].n;
 if(perms!==0)throw Error('SERIAL_DILUTION_PERMISSIONS_REVIEW_REQUIRED');
 if(apply){
  await db.query("SELECT pg_advisory_xact_lock(hashtext('ajine:serial-dilution-lineage'))");
  await db.query(await readFile(new URL('../server/migrations/serial_dilution_lineage.sql',import.meta.url),'utf8'));
  const check=(await db.query(`SELECT
   (SELECT count(*)::int FROM public."AJINE_Macro_Allocation_Requests" r WHERE allocation_status='serial_submitted' AND NOT EXISTS(SELECT 1 FROM ajine_private.serial_dilution_submissions s WHERE s.request_id=r.id)) AS missing_snapshots,
   (SELECT count(*)::int FROM public.directus_fields WHERE collection='Dilution_Serial_Log' AND readonly=true) AS readonly_fields,
   (SELECT count(*)::int FROM public."Dilution_Serial_Log") AS lineage_rows`)).rows[0];
  if(check.missing_snapshots!==0||check.readonly_fields!==15||check.lineage_rows!==0)throw Error('SERIAL_DILUTION_INSTALL_READBACK_FAILED');
  await db.query('SAVEPOINT log_guard');let blocked=false;
  try{await db.query('UPDATE public."Dilution_Serial_Log" SET source_serial=source_serial WHERE false');}catch(e){blocked=String(e.message).includes('DILUTION_SERIAL_LOG_EXECUTION_DISABLED');}
  await db.query('ROLLBACK TO SAVEPOINT log_guard');await db.query('RELEASE SAVEPOINT log_guard');
  if(!blocked)throw Error('SERIAL_DILUTION_LOG_GUARD_FAILED');
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,verified:true,blueprintCaptureInstalled:apply,serialLogInstalled:apply,executionEnabled:false,inventoryChanged:false,legacyDilutionChanged:false,serialsCreated:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
