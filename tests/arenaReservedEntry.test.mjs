import test from 'node:test';
import assert from 'node:assert/strict';
import {publicRoom,arenaReservedEntryRoute,enterReservedRoom,openReservedRoom} from '../server/arenaReservedEntry.mjs';
const id='d8f4980f-b35d-45b3-8e0f-20a17ad03001',reservationId='53a2bd80-ed63-4228-8c3d-46381943e937';
const room={id,room_number:'TEST',state:'entry_open',entered:0,entry_capacity:2,offer_quantity:1,drop_at:'2030-01-01',now:'2029-01-01',reserved_pairs:[{reservationId,microCopyNumber:55,macroSerial:'secret-serial',microRarity:'Rare',macroRarity:'Common'}],price_cents:3000,room_price_cents:3000,distribution_type:'purchase_offer'};
function fixture(overrides={},existing=[]){const commands=[];return {commands,async query(q,p){commands.push(q);
 if(q.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
 if(q.startsWith('SELECT id FROM public.'))return {rows:[{id}]};
 if(q.startsWith('SELECT r.id'))return {rows:[{...room,...overrides}]};
 if(q.startsWith('SELECT id,entered_at'))return {rows:existing};
 if(q.startsWith('SELECT id,copy_number'))return {rows:[{id:reservationId,copy_number:55,root_serial:'secret-serial',state:'reserved'}]};
 if(q.startsWith('INSERT INTO'))return {rows:[{id:'entry',seat_number:p[3]}]};
 if(q.startsWith('UPDATE'))return {rows:[{id}]};
 return {rows:[]};}}}
test('public offer contains no private serial, no payment',()=>{const p=publicRoom(room);assert.equal(p.status,'open');assert.equal(p.entryPriceCents,0);assert.equal(p.priceCents,3000);assert.equal(p.purchaseAuthorized,false);assert.equal(p.offers[0].copyNumber,55);assert.ok(!JSON.stringify(p).includes('secret-serial'));});
test('enter exactly one record; lock precedes insert',async()=>{const db=fixture();const p=await enterReservedRoom(db,id,'user_test',{enter:true});assert.equal(p.entered,true);assert.equal(p.room.entered,1);assert.ok(db.commands.findIndex(q=>q.includes('FOR UPDATE'))<db.commands.findIndex(q=>q.startsWith('INSERT')));assert.equal(db.commands.at(-1),'COMMIT');});
test('duplicate replay even when full, no insert',async()=>{const db=fixture({entered:2},[{id:'existing'}]);const p=await enterReservedRoom(db,id,'user_test',{enter:true});assert.equal(p.replayed,true);assert.ok(!db.commands.some(q=>q.startsWith('INSERT')));});
test('closed, full and upcoming reject admission',async()=>{for(const r of [{entered:2},{state:'reserved'},{now:'2030-01-02'}]){const db=fixture(r);await assert.rejects(enterReservedRoom(db,id,'user_test',{enter:true}),/ENTRY_CLOSED/);assert.equal(db.commands.at(-1),'ROLLBACK');}});
test('opening only reserved exact pair, no inventory writes',async()=>{const db=fixture({state:'reserved'});assert.equal((await openReservedRoom(db,id)).state,'entry_open');assert.equal(db.commands.filter(q=>q.startsWith('UPDATE')).length,1);const expired=fixture({state:'reserved',now:'2030-01-02'});await assert.rejects(openReservedRoom(expired,id),/DROP_TIME_PASSED/);});
test('disabled and unauthorized routes never open database',async()=>{for(const env of [{},{AJINE_RESERVED_ARENA_ENTRY_ENABLED:'true',AJINE_CAMPAIGN_DATABASE_URL:'db'}]){let status;const req={method:'POST',headers:{origin:'https://thirdparty-tz9x.onrender.com'},url:'/api/arena/reserved-rooms/entry'};await arenaReservedEntryRoute(req,{setHeader(){}},req.url,(_,s)=>{status=s},()=>({roomId:id}),{env,verify:async()=>{throw Error('bad')},openDb:async()=>assert.fail('untrusted db')});assert.equal(status,env.AJINE_CAMPAIGN_DATABASE_URL?401:503);}});

test('unpriced collector room cannot open or admit entries',async()=>{const db=fixture({state:'reserved',price_cents:0,room_price_cents:0});assert.equal(publicRoom({...room,price_cents:0,room_price_cents:0}).priceCents,null);await assert.rejects(openReservedRoom(db,id),/ROOM_PRICE_NOT_READY/);await assert.rejects(enterReservedRoom(fixture({price_cents:0,room_price_cents:0}),id,'user_test',{enter:true}),/ENTRY_CLOSED/);});


test('winner inbox is private, read-only, and counts pending offers not entries',async()=>{
 const {readReservedArenaInbox}=await import('../server/arenaReservedEntry.mjs');
 const queries=[];
 const db={async query(q,p){queries.push([q,p]);return {rows:q.includes('current_database')?[{name:'ajine_nft_postgres'}]:[{roomId:id,copyNumber:55,priceCents:3000}]};}};
 const result=await readReservedArenaInbox(db,'user_winner');
 assert.equal(result.count,1);assert.equal(result.claimAuthorized,false);
 assert.deepEqual(queries[1][1],['user_winner']);
 // The free claim control matches both the room and the album.
 assert.match(queries[1][0],/a\.album_id AS "albumId"/);
 for(const x of ["n.owner_ref=$1","r.state='claim_open'","p.state='reserved'","t.claim_deadline>statement_timestamp()","arena_reserved_drop_awards"])assert.ok(queries[1][0].includes(x));
 assert.ok(queries.every(([q])=>q.startsWith('SELECT')));
 await assert.rejects(readReservedArenaInbox(db,'other'),/INVALID_ENTRY/);
});
test('inbox uses verified identity and rejects unauthenticated access',async()=>{
 const path='/api/arena/reserved-rooms/inbox';
 const env={AJINE_RESERVED_ARENA_ENTRY_ENABLED:'true',AJINE_CAMPAIGN_DATABASE_URL:'db'};
 let status,payload,closed=false;
 const req={method:'GET',headers:{},url:path+'?owner=user_other'};
 const respond=(_,s,d)=>{status=s;payload=d;};
 await arenaReservedEntryRoute(req,{setHeader(){}},path,respond,()=>({}),{env,verify:async()=>({verified:false}),openDb:async()=>assert.fail('unauthenticated')});
 assert.equal(status,401);
 await arenaReservedEntryRoute(req,{setHeader(){}},path,respond,()=>({}),{env,verify:async()=>({verified:true,userId:'user_winner'}),openDb:async()=>({async query(q,p){if(q.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};assert.deepEqual(p,['user_winner']);return {rows:[]};},async end(){closed=true;}})});
 assert.equal(status,200);assert.equal(payload.count,0);assert.equal(closed,true);
});

test('seat reservations persist exact requested numbers and expose only occupancy',async()=>{
 const ready={seat_schema_ready:true,occupied_seats:[1],entered:1};
 const db=fixture(ready);
 const result=await enterReservedRoom(db,id,'user_new',{enter:true,seatNumber:2});
 assert.equal(result.seatNumber,2);assert.deepEqual(result.room.occupiedSeats,[1,2]);assert.equal(result.room.status,'full');assert.equal(result.room.seatSelectionReady,true);
 assert.ok(db.commands.findIndex(q=>q.includes('FOR UPDATE'))<db.commands.findIndex(q=>q.startsWith('SELECT r.id')));
 assert.ok(db.commands.some(q=>q.includes('entered_at,seat_number')));
 assert.ok(!JSON.stringify(result.room).includes('user_new'));
 for(const [seat,message] of [[1,/SEAT_TAKEN/],[3,/INVALID_SEAT/],[0,/INVALID_SEAT/],[1.5,/INVALID_SEAT/]]) {
  const d=fixture(ready);await assert.rejects(enterReservedRoom(d,id,'user_new',{enter:true,seatNumber:seat}),message);assert.ok(!d.commands.some(q=>q.startsWith('INSERT')));
 }
});
test('closed rooms retain occupied seat numbers and entry replay preserves original seat',async()=>{
 const ready={seat_schema_ready:true,occupied_seats:[1,2],entered:2,state:'closed'};
 const r=await enterReservedRoom(fixture(ready,[{id:'existing',seat_number:1}]),id,'user_test',{enter:true,seatNumber:2});
 assert.equal(r.seatNumber,1);assert.equal(r.replayed,true);assert.deepEqual(r.room.occupiedSeats,[1,2]);assert.equal(r.room.status,'closed');
 await assert.rejects(enterReservedRoom(fixture(ready),id,'user_new',{enter:true,seatNumber:2}),/ENTRY_CLOSED/);
});
test('old schema remains readable but explicit seat selection fails closed',async()=>{
 assert.equal(publicRoom(room).seatSelectionReady,false);
 await assert.rejects(enterReservedRoom(fixture(),id,'user_test',{enter:true,seatNumber:1}),/SEATS_UNAVAILABLE/);
 const r=await enterReservedRoom(fixture({seat_schema_ready:true,occupied_seats:[1],entered:1}),id,'user_test',{enter:true});
 assert.equal(r.seatNumber,2);
});
test('seat selection wire route accepts chosen seat under verified identity',async()=>{
 const path='/api/arena/reserved-rooms/entry',req={method:'POST',headers:{},url:path};let response;
 const db=fixture({seat_schema_ready:true,occupied_seats:[],entered:0});db.end=async()=>{};
 await arenaReservedEntryRoute(req,{setHeader(){}},path,(_,s,d)=>response={s,d},()=>({roomId:id,seatNumber:2}),{env:{AJINE_RESERVED_ARENA_ENTRY_ENABLED:'true',AJINE_CAMPAIGN_DATABASE_URL:'db'},verify:async()=>({verified:true,userId:'user_test'}),openDb:async()=>db});
 assert.equal(response.s,200);assert.equal(response.d.seatNumber,2);
});
