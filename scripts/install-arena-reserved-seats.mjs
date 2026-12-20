import {readFile} from 'node:fs/promises';
import pg from 'pg';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(a=>a!=='--apply')||(apply&&process.env.AJINE_CONFIRM_ARENA_SEATS!=='YES'))throw Error('ARENA_SEAT_SCHEMA_CONFIRMATION_REQUIRED');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!connectionString)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:60000});
await db.connect();
try{
 await db.query('BEGIN');
 if((await db.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres')throw Error('DATABASE_MISMATCH');
 await db.query("SET LOCAL lock_timeout='5s'");
 await db.query(await readFile(new URL('../server/migrations/arena_reserved_seats.sql',import.meta.url),'utf8'));
 const result=(await db.query(`SELECT count(*)::int AS entries,
  count(*) FILTER (WHERE e.seat_number<1 OR e.seat_number>t.entry_capacity OR e.seat_number IS NULL)::int AS invalid
  FROM ajine_private.arena_reserved_room_entries e JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=e.room_id`)).rows[0];
 if(result.invalid!==0)throw Error('ARENA_SEAT_READBACK_FAILED');
 await db.query(apply?'COMMIT':'ROLLBACK');
 console.log(JSON.stringify({validated:true,applied:apply,entries:result.entries,invalid:result.invalid,inventoryChanged:false,roomsOpened:false,awardsChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
