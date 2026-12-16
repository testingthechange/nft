import pg from 'pg';
import {readFile} from 'node:fs/promises';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(v=>v!=='--apply')||(apply&&process.env.AJINE_CONFIRM_ARENA_ROOM_ENTRANCE_SCHEMA!=='YES'))throw Error('ARENA_ROOM_ENTRANCE_SCHEMA_CONFIRMATION_REQUIRED');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!connectionString)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:60000});
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 if(apply){
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  await db.query(await readFile(new URL('../server/migrations/arena_room_entrance_receipts.sql',import.meta.url),'utf8'));
 }
 const {rows:[proof]}=await db.query(`SELECT to_regclass('ajine_private.arena_room_entrance_receipts') IS NOT NULL AS schema,
 EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass('ajine_private.arena_room_entrance_receipts') AND tgname='arena_room_entrance_receipt_locked' AND tgenabled='O') AS immutable,
 to_regclass('ajine_private.arena_macro_po_receipts') IS NOT NULL AS macro_receipt,
 to_regclass('public."Micro_Journal"') IS NOT NULL AND to_regclass('public."Micro_Ledger"') IS NOT NULL AND to_regclass('public."Micro_Copy_Log"') IS NOT NULL AND to_regclass('public."Micro_Inventory"') IS NOT NULL AS micro_accounting`);
 if(apply&&!Object.values(proof).every(v=>v===true))throw Error('ARENA_ROOM_ENTRANCE_SCHEMA_READBACK_FAILED');
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,...proof,inventoryChanged:false,journalChanged:false,activation:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
