import pg from 'pg';
import {readFile} from 'node:fs/promises';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(v=>v!=='--apply')||(apply&&process.env.AJINE_CONFIRM_LIVE_SERIAL_DILUTION_SCHEMA!=='YES'))throw Error('LIVE_DILUTION_SCHEMA_CONFIRMATION_REQUIRED');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!connectionString)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:60000});
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply){
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  await db.query(await readFile(new URL('../server/migrations/live_serial_dilution_consumers.sql',import.meta.url),'utf8'));
 }
 const [{schema,guard,submission_guard,immutable}]=(await db.query(`SELECT
 to_regclass('ajine_private.dilution_artwork_snapshots') IS NOT NULL AS schema,
 position('SERIAL_DILUTION_LIVE_REQUEST_NOT_CONFIRMED' IN pg_get_functiondef('ajine_private.block_dilution_serial_commit()'::regprocedure))>0 AS guard,
 position('ajine.serial_dilution_live' IN pg_get_functiondef('ajine_private.guard_serial_dilution_submission()'::regprocedure))>0 AS submission_guard,
 EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='dilution_artwork_snapshot_locked' AND tgenabled='O') AS immutable`)).rows;
 if(apply&&![schema,guard,submission_guard,immutable].every(Boolean))throw Error('LIVE_DILUTION_SCHEMA_READBACK_FAILED');
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,schema,guard,submission_guard,immutable,inventoryChanged:false,journalChanged:false,executionPerformed:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
