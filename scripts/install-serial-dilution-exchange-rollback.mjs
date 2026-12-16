import pg from 'pg';
import {readFile} from 'node:fs/promises';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_SERIAL_DILUTION_EXCHANGE!=='YES'))throw Error('SERIAL_DILUTION_EXCHANGE_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply)await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
 const summary=async()=>(await db.query("SELECT accounting_scope,event_type,count(*)::int AS lines,sum(debit_units)::text AS debits,sum(credit_units)::text AS credits FROM ajine_private.macro_official_journal GROUP BY accounting_scope,event_type ORDER BY accounting_scope,event_type")).rows;
 const prior=await summary();
 if((await db.query('SELECT count(*)::int AS n FROM public."Dilution_Serial_Log"')).rows[0].n!==0)throw Error('COMMITTED_LINEAGE_EXISTS');
 if(apply){
  for(const name of ['serial_dilution_exchange_rollback','dilution_submission_guard','macro_official_dilution_ledger'])await db.query(await readFile(new URL('../server/migrations/'+name+'.sql',import.meta.url),'utf8'));
  const check=(await db.query(`SELECT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='dilution_serial_commit_disabled' AND tgrelid='public."Dilution_Serial_Log"'::regclass AND tgdeferrable AND tginitdeferred AND tgenabled='O') AS guarded`)).rows[0];
  if(!check.guarded||JSON.stringify(await summary())!==JSON.stringify(prior))throw Error('SERIAL_DILUTION_INSTALL_READBACK_FAILED');
 }
 if(prior.some(x=>x.debits!==x.credits))throw Error('MACRO_ACCOUNTING_UNBALANCED');
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,verified:true,rollbackExchangeInstalled:apply,executionEnabled:false,accountingUnchanged:true,inventoryChanged:false,legacyDilutionChanged:false,summary:prior}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
