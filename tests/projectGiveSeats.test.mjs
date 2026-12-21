import test from 'node:test';
import assert from 'node:assert/strict';
import {enterReservedRoom,readReservedArenaInbox} from '../server/arenaReservedEntry.mjs';
import {projectRoom as id} from '../server/projectGiveSeats.mjs';
import {planReservedArenaDrop} from '../server/arenaRoomDrop.mjs';
import {randomUUID} from 'node:crypto';

const members=['user_First','user_Second'];
const room={id,album_id:'ALBUM-BETA-share_899098',offer_quantity:10,entry_capacity:10,
 state:'entry_open',drop_at:'2030-01-02T00:00:00Z',now:'2030-01-01T00:00:00Z',
 price_cents:0,room_price_cents:0,distribution_type:'giveaway',owner_slots_ready:true,seat_schema_ready:true};
function fixture(){
 const entries=[];
 const db={query:async(q,p)=>{
  if(q.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(q.startsWith('SELECT id FROM public.'))return {rows:[{id}]};
  if(q.startsWith('SELECT r.id,r.room_number'))return {rows:[{...room,entered:entries.length,occupied_seats:entries.map(e=>e.seat_number)}]};
  if(q.startsWith('SELECT en.owner_ref'))return {rows:members.map(owner_ref=>({owner_ref}))};
  if(q.startsWith('SELECT id,entered_at'))return {rows:entries.filter(e=>e.owner_ref===p[1])};
  if(q.startsWith('INSERT INTO')){
   assert.equal(p[4],entries.filter(e=>e.owner_ref===p[2]).length+1);
   const row={id:p[1],owner_ref:p[2],seat_number:p[3]};entries.push(row);return {rows:[row]};
  }
  if(q.includes('AS "roomId"'))return {rows:db.awards.filter(a=>a.ownerRef===p[0])};
  return {rows:[]};
 }};
 const reserve=(who,seatNumber)=>enterReservedRoom(db,id,who,{enter:true,seatNumber});
 return {db,entries,reserve};
}
test('only the two original entrants can reserve seats, repeats are safe and the sixth seat is refused',async()=>{
 const {db,reserve,entries}=fixture();
 await assert.rejects(reserve('user_Other',1),/PRIVATE_TEST_ROOM/);
 for(const seat of [5,1,9,3,7])await reserve(members[0],seat);
 assert.deepEqual((await enterReservedRoom(db,id,members[0])).seatNumbers,[1,3,5,7,9]);
 assert.equal((await reserve(members[0],9)).replayed,true);
 await assert.rejects(reserve(members[0],2),/SEAT_LIMIT/);
 await assert.rejects(reserve(members[1],5),/SEAT_TAKEN/);
 assert.equal(entries.length,5);
});
test('five per member fill one room and produce ten separate awards and two five-item inboxes',async()=>{
 const {db,reserve,entries}=fixture();
 for(let n=1;n<=10;n++)await reserve(members[n%2],n);
 const input={room:{id,albumEdition:7,state:'entry_open',entryCapacity:10,offerQuantity:10,distributionType:'giveaway',priceCents:0,dropAt:room.drop_at,claimDeadline:'2030-01-03T00:00:00Z'},
 units:entries.map((e,i)=>({roomId:id,albumEdition:7,copyNumber:i+1,macroSerial:'serial'+i,reservationId:randomUUID(),microState:'reserved',macroState:'reserved'})),
 entries:entries.map(e=>({roomId:id,entryId:e.id,ownerRef:e.owner_ref,enteredAt:room.now})),fullGiveaway:true,asOf:'2030-01-01T01:00:00Z'};
 const result=planReservedArenaDrop(input);
 db.awards=result.awards;
 assert.equal(result.awards.length,10);
 assert.equal(new Set(result.awards.map(a=>a.reservationId)).size,10);
 for(const user of members)assert.equal((await readReservedArenaInbox(db,user)).count,5);
 assert.throws(()=>planReservedArenaDrop({...input,entries:input.entries.slice(1)}),/NOT_FULL/);
 input.entries[0].ownerRef=input.entries[1].ownerRef;
 assert.throws(()=>planReservedArenaDrop(input),/ENTRIES_INVALID/);
});

test('one confirmation saves five numbered seats and a retry repeats no inserts',async()=>{
 const {db,entries}=fixture();
 const confirm=seatNumbers=>enterReservedRoom(db,id,members[0],{enter:true,seatNumbers});
 for(const seats of [[],[1,1],[0],[1,2,3,4,5,6],[1,11],['2'],null])await assert.rejects(confirm(seats),/INVALID_SEAT/);
 assert.equal(entries.length,0);
 const result=await confirm([9,3,1,5,7]);
 assert.deepEqual(result.seatNumbers,[1,3,5,7,9]);
 assert.equal(result.room.entered,5);
 assert.equal((await confirm([9,3,1,5,7])).replayed,true);
 await assert.rejects(confirm([2]),/SEAT_LIMIT/);
 assert.equal(entries.length,5);
});
test('conflicting seat blocks the whole selection and preserves confirmed seats',async()=>{
 const {db,entries,reserve}=fixture();
 await reserve(members[0],1);
 await reserve(members[1],9);
 const confirm=seatNumbers=>enterReservedRoom(db,id,members[0],{enter:true,seatNumbers});
 await assert.rejects(confirm([3,9]),/SEAT_TAKEN/);
 await assert.rejects(confirm([1,4]),/SELECTION_CHANGED/);
 await assert.rejects(confirm([2,3,4,5,6]),/SEAT_LIMIT/);
 assert.equal(entries.length,2);
 assert.deepEqual((await confirm([2,3,4,5])).seatNumbers,[1,2,3,4,5]);
});

test('confirm endpoint accepts an authenticated batch and never auto-assigns a missing selection',async()=>{
 const {arenaReservedEntryRoute}=await import('../server/arenaReservedEntry.mjs');
 const {db,entries}=fixture();
 db.end=async()=>{};
 const path='/api/arena/reserved-rooms/confirm';
 async function post(body){
  let result;
  await arenaReservedEntryRoute({method:'POST',headers:{}},{setHeader(){}},path,(_,status,data)=>result={status,data},async()=>({roomId:id,...body}),
   {env:{AJINE_RESERVED_ARENA_ENTRY_ENABLED:'true',AJINE_CAMPAIGN_DATABASE_URL:'fixture'},verify:async()=>({verified:true,userId:members[0]}),openDb:async()=>db});
  return result;
 }
 assert.equal((await post({})).status,400);
 assert.equal((await post({seatNumber:1,seatNumbers:[1]})).status,400);
 assert.equal(entries.length,0);
 const result=await post({seatNumbers:[5,3],userId:members[1]});
 assert.equal(result.status,200);
 assert.deepEqual(result.data.seatNumbers,[3,5]);
 assert.ok(entries.every(e=>e.owner_ref===members[0]));
});
