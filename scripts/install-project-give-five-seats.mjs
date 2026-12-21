import {readFile} from 'node:fs/promises';
import {testMembers} from '../server/projectGiveSeats.mjs';
import pg from 'pg';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(a=>a!=='--apply')||(apply&&process.env.AJINE_CONFIRM_PROJECT_GIVE_FIVE_SEATS!=='YES'))throw Error('ARENA_SEAT_SCHEMA_CONFIRMATION_REQUIRED');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!connectionString)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:60000});
await db.connect();
try{
 await db.query('BEGIN');
 if((await db.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres')throw Error('DATABASE_MISMATCH');
 await db.query("SET LOCAL lock_timeout='5s'");
 const members=await testMembers(db);
 if(members.length!==2)throw Error('ORIGINAL_ARENA_TEST_PAIR_REQUIRED');
 const target=await db.query(`SELECT r.state FROM public."Arena_Rooms" r
  JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=r.id
  JOIN public."Edition_Micro" e ON t.album_edition=e.id
  JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign
  WHERE r.id='f5f046fe-8903-4549-8930-ce1543032c37' AND a.album_id='ALBUM-BETA-share_899098'
  AND t.distribution_type='giveaway' AND t.price_cents=0 AND t.entry_capacity=10 AND t.offer_quantity=10
  AND NOT EXISTS(SELECT 1 FROM ajine_private.arena_reserved_room_entries n WHERE n.room_id=r.id AND NOT(n.owner_ref=ANY($1::text[])))
  FOR UPDATE OF r`,[members]);
 if(target.rows.length!==1)throw Error('PROJECT_GIVE_ROOM_MISMATCH');
 const numbered=(await db.query("SELECT to_regclass('ajine_private.arena_reserved_room_seat_unique') IS NOT NULL AS ready")).rows[0].ready;
 if(!numbered)await db.query(await readFile(new URL('../server/migrations/arena_reserved_seats.sql',import.meta.url),'utf8'));
 await db.query(await readFile(new URL('../server/migrations/project_give_five_seats.sql',import.meta.url),'utf8'));
 const {rows:[guard]}=await db.query(`SELECT
  to_regclass('ajine_private.arena_owner_slot_unique') IS NOT NULL AND
  to_regclass('ajine_private.arena_reserved_room_seat_unique') IS NOT NULL AND
  NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='ajine_private.arena_reserved_room_entries'::regclass
   AND contype='u' AND pg_get_constraintdef(oid)='UNIQUE (room_id, owner_ref)') AS ready`);
 if(!guard.ready)throw Error('PROJECT_GIVE_SEATS_NOT_READY');
 const result=(await db.query(`SELECT count(*)::int AS entries,
  count(*) FILTER (WHERE e.seat_number<1 OR e.seat_number>t.entry_capacity OR e.seat_number IS NULL)::int AS invalid
  FROM ajine_private.arena_reserved_room_entries e JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=e.room_id`)).rows[0];
 if(result.invalid!==0)throw Error('ARENA_SEAT_READBACK_FAILED');
 await db.query(apply?'COMMIT':'ROLLBACK');
 console.log(JSON.stringify({validated:true,applied:apply,testers:members.length,seatsPerTester:5,entries:result.entries,invalid:result.invalid,inventoryChanged:false,roomsOpened:false,awardsChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}

