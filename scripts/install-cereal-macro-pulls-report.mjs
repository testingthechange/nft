import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {projectMacroPulls} from '../server/cerealMacroPullsReport.mjs';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_CEREAL_MACRO_PULLS!=='YES')throw Error('AJINE_CONFIRM_CEREAL_MACRO_PULLS=YES required');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!connectionString)throw Error('NFT_DATABASE_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:20000});
await db.connect();
try{
 await db.query('BEGIN');
 if((await db.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 await db.query(await readFile(new URL('../server/migrations/cereal_macro_pulls_report.sql',import.meta.url),'utf8'));
 const report=projectMacroPulls((await db.query('SELECT * FROM ajine_private.cereal_macro_pulls_report')).rows);
 if((await db.query("SELECT has_table_privilege('cereal_report_reader','ajine_private.cereal_macro_pulls_report','SELECT') AS ok")).rows[0].ok!==true)throw Error('CEREAL_READ_GRANT_FAILED');
 await db.query(apply?'COMMIT':'ROLLBACK');
 console.log(JSON.stringify({apply,verified:true,...report,inventoryChanged:false},null,2));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
finally{await db.end();}
