import test from 'node:test';
import assert from 'node:assert/strict';
import {planReservedArenaDrop} from '../server/arenaRoomDrop.mjs';
import {planArenaInventoryMovement} from '../server/arenaInventoryLifecycle.mjs';
import {runReservedArenaDrop,dryRunReservedArenaDrop} from '../server/arenaPairedJournalWriter.mjs';
const id='12345678-1234-1234-1234-123456789abc';
const uuid=(prefix,i)=>prefix+'-'+String(i+1).padStart(12,'0');
const room={id,albumEdition:2,state:'entry_open',offerQuantity:3,entryCapacity:300,distributionType:'purchase_offer',priceCents:3000,dropAt:'2027-01-01T01:00:00Z',claimDeadline:'2027-01-02T00:00:00Z'};
const asOf=room.dropAt;
const units=[77,121,777].map((copyNumber,i)=>({reservationId:uuid('aaaaaaaa-aaaa-aaaa-aaaa',i),roomId:id,albumEdition:2,copyNumber,macroSerial:'MACRO-RARE-'+i,microState:'reserved',macroState:'reserved'}));
const entrants=n=>Array.from({length:n},(_,i)=>({entryId:uuid('bbbbbbbb-bbbb-bbbb-bbbb',i),roomId:id,ownerRef:'user_Entrant'+i,enteredAt:'2027-01-01T00:00:00Z'}));
const plan=(entries,patch={})=>planReservedArenaDrop({room,units,entries,asOf,random:n=>n-1,...patch});
test('3 offers and 300 free entrants: choose 3 distinct people, exact original pairs, no draw of stock',()=>{
 const r=plan(entrants(300));
 assert.equal(r.awards.length,3);assert.equal(r.unassigned.length,0);assert.equal(r.nextState,'claim_open');
 assert.deepEqual(r.awards.map(a=>a.copyNumber),[77,121,777]);assert.deepEqual(r.awards.map(a=>a.macroSerial),units.map(u=>u.macroSerial));
 assert.equal(new Set(r.awards.map(a=>a.ownerRef)).size,3);assert.equal(r.newInventorySelections,0);assert.equal(r.mintAuthorized,false);
});
test('all 200 giveaway entrants win; no duplicate assignment or leftover inventory',()=>{
 const common=Array.from({length:200},(_,i)=>({...units[0],reservationId:uuid('aaaaaaaa-aaaa-aaaa-aaaa',i),copyNumber:52+i,macroSerial:'COMMON-'+i}));
 const r=plan(entrants(200),{room:{...room,offerQuantity:200,entryCapacity:200,distributionType:'giveaway',priceCents:0},units:common});
 assert.equal(r.awards.length,200);assert.equal(r.unassigned.length,0);
 assert.equal(new Set(r.awards.map(a=>a.entryId)).size,200);assert.equal(new Set(r.awards.map(a=>a.reservationId)).size,200);
});
test('undersubscribed room returns unused original pairs; empty room closes',()=>{
 const r=plan(entrants(2));assert.equal(r.awards.length,2);assert.deepEqual(r.unassigned,[units[2]]);
 const release=planArenaInventoryMovement({room:{...room,state:'entry_closed'},units:r.unassigned,action:'release',asOf,evidence:{verified:true,kind:'unassigned_at_drop',roomId:id,reservationIds:[units[2].reservationId]}});
 assert.equal(release.entries[0].micro.copyNumber,777);assert.equal(release.entries[0].macro.cardSerialId,units[2].macroSerial);
 assert.throws(()=>planArenaInventoryMovement({room:{...room,state:'entry_closed'},units:r.unassigned,action:'release',asOf,evidence:{verified:true,kind:'unassigned_at_drop',roomId:id,reservationIds:[units[0].reservationId]}}),/RELEASE_NOT_DUE/);
 const empty=plan([]);assert.equal(empty.nextState,'closed');assert.equal(empty.unassigned.length,3);assert.equal(empty.awards.length,0);
});
test('fail closed for early/late drop, duplicate entries, wrong room, nonreserved stock and invalid RNG',()=>{
 const entries=entrants(3);
 for(const patch of [{asOf:'2027-01-01T00:59:59Z'},{asOf:room.claimDeadline},{room:{...room,state:'draft'}},{room:{...room,priceCents:0}},{room:{...room,entryCapacity:2}},
  {entries:[entries[0],{...entries[1],ownerRef:entries[0].ownerRef}]},{entries:[{...entries[0],enteredAt:room.dropAt}]},{entries:[{...entries[0],roomId:'other'}]},
  {units:units.slice(1)},{units:[units[0],units[0],units[2]]},{units:[{...units[0],macroState:'issued'},...units.slice(1)]},{random:n=>n}]){
  assert.throws(()=>plan(entries,patch));
 }
});
test('wrong database cannot run or dry-run a Drop',async()=>{
 for(const run of [db=>runReservedArenaDrop(db,{roomId:id}),db=>dryRunReservedArenaDrop(db,{pairedMigration:'arena_paired_reservations',dropMigration:'arena_reserved_drop_runs'})]){
  const calls=[];const db={query:async sql=>{calls.push(sql);return {rows:[{name:'wrong'}]};}};
  await assert.rejects(run(db),/NFT_DB_MISMATCH/);assert.deepEqual(calls,['BEGIN','SELECT current_database() AS name','ROLLBACK']);
 }
});

test('full free cohort can drop early, but never drops partial; paid rooms unchanged',()=>{
 const early='2027-01-01T00:30:00Z';
 const free={...room,entryCapacity:3,distributionType:'giveaway',priceCents:0};
 const result=plan(entrants(3),{room:free,asOf:early,fullGiveaway:true});
 assert.equal(result.awards.length,3);assert.equal(result.unassigned.length,0);assert.equal(result.mintAuthorized,false);
 for(const at of [early,room.dropAt])assert.throws(()=>plan(entrants(2),{room:free,asOf:at,fullGiveaway:true}),/GIVEAWAY_NOT_FULL/);
 assert.throws(()=>plan(entrants(3),{room:free,asOf:early}),/DROP_ROOM_INVALID/);
 assert.throws(()=>plan(entrants(3),{asOf:early,fullGiveaway:true}),/DROP_ROOM_INVALID/);
});
