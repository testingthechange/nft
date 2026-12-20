// Operator-only schedule correction. No allocation, issuance, or payment.
import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {openReservedRoom} from '../server/arenaReservedEntry.mjs';
const [roomNumber,minutesArg,...flags]=process.argv.slice(2);
const minutes=Number(minutesArg),apply=flags.includes('--apply'),open=flags.includes('--open');
if(!/^[A-Za-z0-9_-]{1,64}$/.test(roomNumber??'')||!Number.isInteger(minutes)||minutes<5||minutes>1440||flags.some(x=>!['--apply','--open'].includes(x))||open&&!apply||apply&&process.env.AJINE_CONFIRM_ARENA_RESCHEDULE!=='YES')throw Error('ARENA_RESCHEDULE_USAGE');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.AJINE_NFT_DATABASE_URL;
if(!connectionString)throw Error('ARENA_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:20000});
const one=async(q,p=[])=>{const {rows}=await db.query(q,p);if(rows.length!==1)throw Error('ARENA_RESCHEDULE_EXPECTED_ONE_ROW');return rows[0];};
await db.connect();
let committed=false;
try{
 await db.query('BEGIN');
 if((await one('SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 await db.query("SET LOCAL lock_timeout='5s'");
 // Apply the versioned guarded reschedule branch, including prior controls.
 await db.query(await readFile(new URL('../server/migrations/arena_room_reservation_controls.sql',import.meta.url),'utf8'));
 const r=await one('SELECT * FROM public."Arena_Rooms" WHERE room_number=$1 FOR UPDATE',[roomNumber]);
 if(r.state!=='reserved'||r.reservation_request?.status!=='succeeded'||!Array.isArray(r.reserved_pairs)||r.reserved_pairs.length!==r.offer_quantity)throw Error('ARENA_RESCHEDULE_ROOM_NOT_READY');
 const pairs=(await db.query('SELECT id,copy_number,root_serial,state FROM ajine_private.arena_paired_reservations WHERE room_id=$1 ORDER BY copy_number',[r.id])).rows;
 if(pairs.length!==r.offer_quantity||!pairs.every(p=>p.state==='reserved'&&r.reserved_pairs.some(x=>x.reservationId===p.id&&x.microCopyNumber===p.copy_number&&x.macroSerial===p.root_serial)))throw Error('ARENA_RESCHEDULE_PAIR_MISMATCH');
 const before=await one('SELECT available_copies,reserved_copies,held_copies,issued_copies FROM public."Micro_Inventory" WHERE album_edition=$1',[r.album_edition]);
 const dates=await one("SELECT clock_timestamp()+$1::int*interval '1 minute' AS drop_at",[minutes]);
 await db.query("SELECT set_config('ajine.arena_room_reschedule','yes',true)");
 const saved=await one('UPDATE public."Arena_Rooms" SET drop_at=$2,claim_deadline=$2::timestamptz+(claim_deadline-drop_at) WHERE id=$1 RETURNING id,state,drop_at,claim_deadline,reserved_pairs',[r.id,dates.drop_at]);
 const terms=await one('SELECT drop_at,claim_deadline FROM ajine_private.arena_reserved_room_terms WHERE room_id=$1',[r.id]);
 const after=await one('SELECT available_copies,reserved_copies,held_copies,issued_copies FROM public."Micro_Inventory" WHERE album_edition=$1',[r.album_edition]);
 if(JSON.stringify(before)!==JSON.stringify(after)||JSON.stringify(saved.reserved_pairs)!==JSON.stringify(r.reserved_pairs)||+saved.drop_at!==+terms.drop_at||+saved.claim_deadline!==+terms.claim_deadline)throw Error('ARENA_RESCHEDULE_READBACK_FAILED');
 await db.query(apply?'COMMIT':'ROLLBACK');committed=apply;
 const opened=open?await openReservedRoom(db,r.id):null;
 console.log(JSON.stringify({roomNumber,roomId:r.id,copyNumbers:pairs.map(p=>p.copy_number),dropAt:saved.drop_at,claimDeadline:saved.claim_deadline,roomState:opened?.state??saved.state,roomOpened:!!opened,inventoryChanged:false,rolledBack:!apply}));
}catch(e){if(!committed)await db.query('ROLLBACK').catch(()=>{});throw e;}
finally{await db.end();}
