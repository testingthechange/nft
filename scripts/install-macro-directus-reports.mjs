import pg from 'pg';
import {readFile} from 'node:fs/promises';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_MACRO_DIRECTUS_REPORTS!=='YES')throw Error('CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
try{
 await db.connect();await db.query(apply?'BEGIN ISOLATION LEVEL REPEATABLE READ':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0].n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const source=(await db.query("SELECT to_regclass('ajine_private.macro_official_journal') IS NOT NULL AS journal,to_regclass('ajine_private.macro_official_ledger') IS NOT NULL AS ledger")).rows[0];
 if(!source.journal||!source.ledger)throw Error('OFFICIAL_MACRO_ACCOUNTING_REQUIRED');
 const expected={Macro_Journal:14,Macro_Ledger:10};
 const inspected=(await db.query(`SELECT x.name, to_regclass('public.'||quote_ident(x.name)) IS NOT NULL AS exists,
  c.note,(SELECT count(*)::int FROM information_schema.columns col WHERE col.table_schema='public' AND col.table_name=x.name) AS fields
  FROM (VALUES('Macro_Journal'),('Macro_Ledger')) x(name)
  LEFT JOIN public.directus_collections c ON c.collection=x.name`)).rows;
 for(const c of inspected){
  if(c.exists&&(!c.note?.startsWith('AJINE Macro report snapshot:')||c.fields!==expected[c.name]))throw Error('REPORT_COLLECTION_CONFLICT:'+c.name);
  if(!c.exists&&c.note!=null)throw Error('REPORT_METADATA_CONFLICT:'+c.name);
 }
 const perms=(await db.query(`SELECT count(*)::int AS n FROM public.directus_permissions
 WHERE collection IN ('*','Macro_Journal','Macro_Ledger')`)).rows[0].n;
 if(perms!==0)throw Error('REPORT_ACCESS_POLICY_REVIEW_REQUIRED');
 const unbalanced=(await db.query(`SELECT count(*)::int AS n FROM (SELECT accounting_scope,transaction_id
 FROM ajine_private.macro_official_journal GROUP BY accounting_scope,transaction_id HAVING sum(debit_units)<>sum(credit_units)) t`)).rows[0].n;
 if(unbalanced)throw Error('MACRO_JOURNAL_UNBALANCED');
 if(apply){
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('ajine:macro:directus:report',0))");
  await db.query(await readFile(new URL('../server/migrations/macro_directus_reports.sql',import.meta.url),'utf8'));
  await db.query(await readFile(new URL('../server/migrations/cereal_macro_accounting_report.sql',import.meta.url),'utf8'));
  const access=(await db.query("SELECT has_table_privilege('cereal_report_reader','ajine_private.cereal_macro_journal_summary','SELECT') AND has_table_privilege('cereal_report_reader','ajine_private.cereal_macro_ledger_summary','SELECT') AS ok")).rows[0].ok;
  if(access!==true)throw Error('CEREAL_MACRO_READ_GRANT_FAILED');
  const metadata=(await db.query(`SELECT collection,count(*)::int AS n,bool_and(readonly) AS readonly
   FROM public.directus_fields WHERE collection IN ('Macro_Journal','Macro_Ledger') GROUP BY collection`)).rows;
  if(metadata.length!==2||metadata.some(r=>r.n!==expected[r.collection]||r.readonly!==true))throw Error('DIRECTUS_FIELD_READBACK_FAILED');
  const same=(await db.query(`SELECT
  (SELECT count(*) FROM public."Macro_Journal")=(SELECT count(*) FROM ajine_private.macro_official_journal) AS journal_count,
  (SELECT count(*) FROM public."Macro_Ledger")=(SELECT count(*) FROM ajine_private.macro_official_ledger) AS ledger_count,
  NOT EXISTS(SELECT line_ref,transaction_id,accounting_scope,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units,credit_units,source_reference,occurred_at FROM ajine_private.macro_official_journal
    EXCEPT SELECT id,transaction_id,accounting_scope,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units,credit_units,source_reference,occurred_at FROM public."Macro_Journal") AS journal_match,
  NOT EXISTS(SELECT accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units FROM ajine_private.macro_official_ledger
    EXCEPT SELECT accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units FROM public."Macro_Ledger") AS ledger_match`)).rows[0];
  if(Object.values(same).some(v=>v!==true))throw Error('REPORT_SOURCE_READBACK_FAILED');
  // Prove protection inside a savepoint. No source or report row is modified.
  for(const name of Object.keys(expected)){
   await db.query('SAVEPOINT readonly_check');
   let blocked=false;
   try{await db.query('UPDATE public."'+name+'" SET debit_units=debit_units WHERE false');}
   catch(e){blocked=String(e.message).includes('MACRO_REPORT_READ_ONLY');}
   await db.query('ROLLBACK TO SAVEPOINT readonly_check');
   await db.query('RELEASE SAVEPOINT readonly_check');
   if(!blocked)throw Error('REPORT_WRITE_GUARD_FAILED:'+name);
  }
 }
 const r=(await db.query(`SELECT (SELECT count(*)::int FROM ajine_private.macro_official_journal) AS journal_lines,
 (SELECT count(*)::int FROM ajine_private.macro_official_ledger) AS ledger_rows, transaction_timestamp() AS refreshed_at`)).rows[0];
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,verified:apply,collections:['Macro_Journal','Macro_Ledger'],...r,readOnly:apply,refreshMode:'manual_snapshot',cerealAccountingInstalled:apply,inventoryChanged:false,distributionChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
