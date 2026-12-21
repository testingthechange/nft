import pg from 'pg';
import {readFile} from 'node:fs/promises';
const args=process.argv.slice(2),apply=args.includes('--apply');
if(args.some(x=>x!=='--apply')||apply&&process.env.AJINE_CONFIRM_ARENA_GIVEAWAY_CHECKOUT!=='YES')throw Error('ARENA_GIVEAWAY_EXPLICIT_CONFIRMATION_REQUIRED');
if(!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:20000});await db.connect();
try{
 await db.query('BEGIN');if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');await db.query("SET LOCAL lock_timeout='5s'");
 await db.query(await readFile(new URL('../server/migrations/arena_reserved_giveaway_checkout.sql',import.meta.url),'utf8'));
 const installed=(await db.query("SELECT to_regclass('ajine_private.arena_reserved_giveaway_checkout') IS NOT NULL AS present")).rows[0]?.present===true;
 if(!installed)throw Error('ARENA_GIVEAWAY_SCHEMA_READBACK_FAILED');await db.query(apply?'COMMIT':'ROLLBACK');console.log(JSON.stringify({validated:true,applied:apply,schemaInstalled:apply,roomOpened:false,inventoryChanged:false,mintAuthorized:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
