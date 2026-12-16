import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyAllocatedEditionOrder} from '../server/arenaAllocatedEditionOrder.mjs';
import {readArenaRegistrationEdition,validateArenaRegistrationSnapshot} from '../server/arenaRegistrationEditionRead.mjs';
const micro={editionId:7,editionNumber:2,quantity:500,firstCopy:1001,lastCopy:1500,backsideColor:'#E5E7EB'};
const reg={arena_slot_number:3,micro_edition_snapshot:micro,copy_number:1234,share_id:'share_12',order_number:'order',clerk_user_id:'user_a',stripe_session_id:'cs_test_a',transaction_number:'pi_a',amount_cents:5000};
const payload={schema:'arena.purchase-order.v1',albumId:'ALBUM-BETA-share_12',manifestId:'pub',dropAt:'2026-01-01T00:00:00.000Z',frozenAt:'2026-01-01T00:01:00.000Z',microEdition:micro,roomCapacity:100,reservedCopyQuantity:200,reservedCopyRange:{first:1100,last:1299},paidQuantity:1,unpaidRoomQuantity:99,unfilledReservedQuantity:199,paidSlots:[{slotNumber:3,orderId:'order'}],inventoryDispatchAuthorized:false};
const order={...payload,purchaseOrderId:'arena-po-'+createHash('sha256').update(JSON.stringify(payload)).digest('hex')};
const assignments=Array.from({length:200},(_,i)=>({slotNumber:i+1,copyNumber:i===2?1234:i===134?1102:1100+i,paid:i===2,orderId:i===2?'order':null}));
const row={micro_edition_snapshot:micro,capacity:100,ceiling:200,manifest_id:'pub',arena_purchase_order:order,assignments};
const args={albumId:payload.albumId,manifestId:'pub',edition:micro,capacity:100,ceiling:200,order,assignments};
test('arena readback is attached to the exact paid copy and room',async()=>{assert.deepEqual(await readArenaRegistrationEdition({query:async(sql,args)=>{assert.match(sql,/o.status='paid'/);assert.deepEqual(args,['share_12','order','user_a','cs_test_a','pi_a',3,1234,5000]);return {rows:[row]};}},reg),{slotNumber:3,manifestId:'pub',roomCeiling:200,roomCapacity:100,purchaseOrderId:order.purchaseOrderId});});
test('no silent admission for incorrect edition, slot, missing assignment',async()=>{for(const rows of [[],[row,row],[{...row,micro_edition_snapshot:{...micro,editionId:8}}],[{...row,capacity:2}]])await assert.rejects(readArenaRegistrationEdition({query:async()=>({rows})},reg),/READBACK_FAILED/);assert.throws(()=>validateArenaRegistrationSnapshot(micro,1501),/EDITION_INVALID/);});
test('legacy and Standard evidence remain unchanged',async()=>{const db={query:()=>{throw Error('unexpected query')}};assert.equal(await readArenaRegistrationEdition(db,{...reg,micro_edition_snapshot:null}),null);assert.equal(await readArenaRegistrationEdition(db,{...reg,arena_slot_number:0}),null);});

test('frozen PO identity survives JSONB reordering; altered range, paid slot or missing PO fails closed',()=>{
 const reordered=Object.fromEntries(Object.entries(order).reverse());
 assert.equal(verifyAllocatedEditionOrder({...args,order:reordered}).purchaseOrderId,order.purchaseOrderId);
 for(const patch of [{order:null},{order:{...order,reservedCopyRange:{first:1101,last:1300}}},{order:{...order,paidQuantity:2}},{order:{...order,purchaseOrderId:'arena-po-'+'0'.repeat(64)}},{assignments:assignments.map((a,i)=>i===2?{...a,orderId:'wrong'}:a)},{assignments:assignments.map((a,i)=>i===2?{...a,copyNumber:1100}:a)}])assert.throws(()=>verifyAllocatedEditionOrder({...args,...patch}),/ARENA_EDITION_PO_MISMATCH/);
});

test('Micro room intake rejects allocation drift before reading or posting paid registrations',async()=>{
 const {readArenaMicroRoom}=await import('../server/readArenaMicroRoom.mjs');
 const calls=[];
 const db={async query(sql){
  calls.push(sql);
  if(sql.startsWith('BEGIN')||sql==='ROLLBACK')return {rows:[]};
  if(sql.includes('current_database'))return {rows:[{name:'directus_h9v5'}]};
  if(sql.includes('JOIN public.ajine_album_arena_drop_allocations'))return {rows:[{...row,arena_purchase_order:null}]};
  throw Error('unexpected downstream read');
 }};
 await assert.rejects(readArenaMicroRoom(db,payload.albumId),/ARENA_EDITION_PO_MISMATCH/);
 assert.equal(calls.at(-1),'ROLLBACK');assert.ok(!calls.some(sql=>sql.startsWith('INSERT')));
});
