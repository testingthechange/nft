import test from 'node:test';
import assert from 'node:assert/strict';
import {processDueReservedRooms,startReservedArenaDropWorker} from '../server/arenaReservedDropWorker.mjs';
import {readDueReservedRooms} from '../server/arenaReservedDropDue.mjs';

function fixture({locked=true,due=['room1','room2'],expired=1,name='ajine_nft_postgres'}={}){
 const queries=[];
 return {queries,async query(q,p){
  queries.push([q,p]);
  if(q.includes('current_database'))return {rows:[{name}]};
  if(q.includes('pg_try_advisory_lock'))return {rows:[{locked}]};
  if(q.includes('SELECT r.id'))return {rows:due.map(id=>({id}))};
  if(q.includes('count(*)'))return {rows:[{n:expired}]};
  if(q.includes('pg_advisory_unlock'))return {rows:[{}]};
  assert.fail('unexpected query');
 }};
}
test('scheduler is opt-in, requires entry and DB gates',()=>{
 for(const env of [{},{AJINE_RESERVED_ARENA_DROP_ENABLED:'true'},{AJINE_RESERVED_ARENA_ENTRY_ENABLED:'true',AJINE_CAMPAIGN_DATABASE_URL:'db'}])assert.equal(startReservedArenaDropWorker({env,openDb:()=>assert.fail('disabled')}),null);
});
test('due query excludes draft, upcoming, expired and incomplete rooms',async()=>{
 const db=fixture();
 assert.deepEqual(await readDueReservedRooms(db),['room1','room2']);
 const [q,p]=db.queries[0];
 for(const x of ["r.state='entry_open'","reservation_request->>'status'='succeeded'",'t.drop_at<=','t.claim_deadline>','statement_timestamp()'])assert.ok(q.includes(x));
 assert.deepEqual(p,[null,null,false]);
});
test('worker dispatches existing authority and reports failed room without blocking others',async()=>{
 const db=fixture(),calls=[];
 const out=await processDueReservedRooms(db,{runDrop:async(d,{roomId})=>{
  assert.equal(d,db);calls.push(roomId);
  if(roomId==='room1')throw Error('ARENA_DROP_RECEIPT_CONFLICT');
  return {winners:2,released:1,replayed:false,newInventorySelections:0};
 }});
 assert.deepEqual(calls,['room1','room2']);
 assert.deepEqual(out.failed,[{roomId:'room1',error:'ARENA_DROP_RECEIPT_CONFLICT'}]);
 assert.equal(out.processed[0].newInventorySelections,0);
 assert.equal(out.expiredHeld,1);
 assert.match(db.queries.at(-1)[0],/pg_advisory_unlock/);
});
test('another worker and wrong database are blocked before drop',async()=>{
 const runDrop=()=>assert.fail('must not execute');
 assert.equal((await processDueReservedRooms(fixture({locked:false}),{runDrop})).busy,true);
 await assert.rejects(processDueReservedRooms(fixture({name:'wrong'}),{runDrop}),/NFT_DB_MISMATCH/);
});

test('opt-in full giveaway candidate uses equal free offers and capacity; passes flag to locked drop',async()=>{
 const db=fixture({due:['room1']}),calls=[];
 const result=await processDueReservedRooms(db,{fullGiveaway:true,runDrop:async(_,{roomId,fullGiveaway})=>{calls.push([roomId,fullGiveaway]);return {winners:10,released:0,replayed:false,newInventorySelections:0};}});
 const [q,p]=db.queries.find(([sql])=>sql.includes('SELECT r.id'));
 assert.match(q,/t.entry_capacity=t.offer_quantity/);assert.match(q,/count\(\*\).*arena_reserved_room_entries/);assert.equal(p[2],true);
 assert.deepEqual(calls,[['room1',true]]);assert.equal(result.processed[0].winners,10);
});
