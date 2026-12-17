import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {projectLiveMacro} from '../server/cerealLiveMacroReport.mjs';

const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_CEREAL_MACRO_LIVE_REPORT!=='YES')throw Error('AJINE_CONFIRM_CEREAL_MACRO_LIVE_REPORT=YES required');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!connectionString)throw Error('NFT_DATABASE_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:20000});
await db.connect();
try{
 await db.query('BEGIN');
 if((await db.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 await db.query(await readFile(new URL('../server/migrations/cereal_macro_live_rarity_report.sql',import.meta.url),'utf8'));
 const {rows:[edition]}=await db.query("SELECT lifetime_max_supply FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I'");
 const {rows}=await db.query("SELECT * FROM ajine_private.cereal_macro_live_rarity_report ORDER BY rarity_tier");
 const report=projectLiveMacro(rows,edition?.lifetime_max_supply);
 const {rows:[access]}=await db.query("SELECT has_table_privilege('cereal_report_reader','ajine_private.cereal_macro_live_rarity_report','SELECT') AS allowed");
 if(access?.allowed!==true)throw Error('REPORT_READER_ACCESS_MISSING');
 await db.query(apply?'COMMIT':'ROLLBACK');
 console.log(JSON.stringify({apply,verified:true,...report,inventoryChanged:false,minted:false}));
}catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
finally{await db.end();}
