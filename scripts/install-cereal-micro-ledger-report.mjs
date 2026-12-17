import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {projectCerealMicroLedger} from '../server/cerealMicroLedgerReport.mjs';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_CEREAL_MICRO_LEDGER!=='YES')throw Error('AJINE_CONFIRM_CEREAL_MICRO_LEDGER=YES required');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!connectionString)throw Error('NFT_DATABASE_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:20000});
await db.connect();
try{
 await db.query('BEGIN');
 if((await db.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 const sql=await readFile(new URL('../server/migrations/cereal_micro_ledger_report.sql',import.meta.url),'utf8');
 await db.query(sql.replace(/^BEGIN;\s*/i,'').replace(/\s*COMMIT;\s*$/i,''));
 const report=projectCerealMicroLedger((await db.query('SELECT * FROM ajine_private.cereal_micro_ledger_report')).rows);
 if(report.albums.some(a=>a.editionBurned===null||a.earlyBurned===null))throw Error('MICRO_BURN_TOTALS_NOT_VERIFIED');
 if(report.albums.some(a=>!a.backsideColor))throw Error('MICRO_BACKSIDE_COLOR_NOT_VERIFIED');
 if(!report.albums.some(a=>a.albumId==='ALBUM-BETA-share_475784'&&a.edition===1&&a.balanced))throw Error('BETA_MAX_LEDGER_NOT_VERIFIED');
 await db.query(apply?'COMMIT':'ROLLBACK');
 console.log(JSON.stringify({apply,verified:true,albums:report.albums,inventoryChanged:false,mysteryChanged:false},null,2));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
finally{await db.end();}
