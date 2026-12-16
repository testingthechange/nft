import pg from 'pg';
import {readFile} from 'node:fs/promises';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_MACRO_DILUTION_LEDGER!=='YES')throw Error('CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:15000});
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const migration=await readFile(new URL('../server/migrations/macro_official_dilution_ledger.sql',import.meta.url),'utf8');
 const query=migration.split('CREATE OR REPLACE VIEW ajine_private.macro_official_journal AS\n')[1]?.split(';')[0];
 if(!query)throw Error('JOURNAL_SQL_MISSING');
 if(apply)await db.query(migration);
 const source=apply?'ajine_private.macro_official_journal':'('+query+')';
 const summary=(await db.query('SELECT accounting_scope,event_type,count(DISTINCT transaction_id)::int AS transactions,count(*)::int AS lines,sum(debit_units)::bigint AS debits,sum(credit_units)::bigint AS credits FROM '+source+' j GROUP BY accounting_scope,event_type ORDER BY accounting_scope,event_type')).rows;
 const unbalanced=(await db.query('SELECT count(*)::int AS n FROM (SELECT accounting_scope,transaction_id FROM '+source+' j GROUP BY accounting_scope,transaction_id HAVING sum(debit_units)<>sum(credit_units)) q')).rows[0].n;
 if(unbalanced!==0)throw Error('MACRO_JOURNAL_UNBALANCED');
 const batchCount=(await db.query('SELECT count(*)::int AS n FROM ajine_private.macro_dilution_batches')).rows[0].n;
 const posted=summary.filter(r=>r.accounting_scope==='legacy_macro_supply').reduce((n,r)=>n+r.transactions,0);
 if(posted!==batchCount)throw Error('MACRO_DILUTION_BATCH_RECONCILIATION_REQUIRED');
 if(apply){
  const ledger=(await db.query('SELECT accounting_scope,sum(debit_units)::bigint AS debits,sum(credit_units)::bigint AS credits FROM ajine_private.macro_official_ledger GROUP BY accounting_scope ORDER BY accounting_scope')).rows;
  if(ledger.some(r=>r.debits!==r.credits))throw Error('MACRO_LEDGER_UNBALANCED');
 }
 const unmatched=(await db.query(`SELECT count(*)::int AS n FROM public."AJINE_Macro_Allocation_Requests" r
 WHERE r.allocation_status='confirmed' AND NOT EXISTS(SELECT 1 FROM ajine_private.macro_dilution_batches b WHERE b.event_id::text=r.macro_transfer_ref::text)`)).rows[0].n;
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,verified:true,viewsInstalled:apply,summary,unmatchedConfirmedRequests:unmatched,inventoryChanged:false,distributionChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
