import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaRoomReservationActionRoute,queueArenaRoomReservation,processNextArenaReservation,actionPath} from '../server/arenaRoomReservationAction.mjs';
import {installArenaRoomReservationAction,flow,operations} from '../scripts/install-arena-room-reservation-action.mjs';
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',token='x'.repeat(40),env={AJINE_ARENA_ROOM_RESERVATION_ENABLED:'true',AJINE_ARENA_ROOM_RESERVATION_TOKEN:token,AJINE_CAMPAIGN_DATABASE_URL:'mock'};
test('action route is disabled by default, rejects unauthorized or bulk requests, and never accepts room terms',async()=>{
 let calls=0;
 const invoke=async({settings=env,auth='Bearer '+token,body={collection:'Arena_Rooms',keys:[id]},method='POST',path=actionPath}={})=>{
  let result;const handled=await arenaRoomReservationActionRoute({method,headers:{authorization:auth}},{},path,(_,status,data)=>{result={status,data};},async()=>body,{env:settings,openDb:async()=>({end:async()=>{}}),queue:async(_,roomId)=>{calls++;assert.equal(roomId,id);return {status:'pending',roomOpened:false};}});
  return {handled,...result};
 };
 assert.equal((await invoke({settings:{}})).status,503);
 assert.equal((await invoke({auth:'Bearer bad'})).status,401);
 assert.equal((await invoke({body:{collection:'Arena_Rooms',keys:[id,id]}})).status,400);
 assert.equal((await invoke({body:{collection:'Wrong',keys:[id]}})).status,400);
 assert.equal((await invoke({method:'PUT'})).status,405);
 assert.equal((await invoke({path:'/other'})).handled,false);
 assert.equal(calls,0);
 assert.deepEqual(await invoke({body:{collection:'Arena_Rooms',keys:[id],offerQuantity:9999}}),{handled:true,status:202,data:{status:'pending',roomOpened:false}});
 assert.equal(calls,1);
});
function mockDb({state='draft',request=null}={}){
 let r={id,state,offer_quantity:3,entry_capacity:3,drop_at:new Date(Date.now()+3600000),claim_deadline:new Date(Date.now()+7200000),distribution_type:'giveaway',price_cents:0,micro_selection:'common_sequential',macro_selection:'common',reserved_pairs:null,reservation_request:request};
 const requests=[],queries=[];
 return {requests,queries,query:async(sql,args)=>{
  queries.push(sql);
  if(sql.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(sql.includes('pg_try_advisory_lock'))return {rows:[{locked:true}]};
  if(sql.includes('FOR UPDATE'))return {rows:[{...r}]};
  if(sql.startsWith('UPDATE public.')){
   const value=JSON.parse(args[1]);r.reservation_request=value;requests.push(value);
   return {rows:[{reservation_request:value}]};
  }
  return {rows:[]};
 }};
}
test('queue is idempotent and writes only pending metadata, not inventory',async()=>{
 const db=mockDb();
 assert.equal((await queueArenaRoomReservation(db,id)).status,'pending');
 assert.equal((await queueArenaRoomReservation(db,id)).replayed,true);
 assert.equal(db.requests.length,1);
 assert.equal(db.queries.some(s=>s.includes('Micro_Inventory')||s.includes('Journal')),false);
});
test('worker processes a durable request then posts success; failed reservation reports failure',async()=>{
 for(const fail of [false,true]){
  const db=mockDb({request:{status:'pending',requestedAt:'2026-12-19T00:00:00Z'}});
  let count=0;
  const output=await processNextArenaReservation(db,{reserve:async(_,args)=>{count++;assert.deepEqual(args,{roomId:id});if(fail)throw Error('MICRO_SELECTION_INSUFFICIENT');return {quantity:3};}});
  assert.equal(count,1);assert.equal(output.roomOpened,false);
  assert.deepEqual(db.requests.map(x=>x.status),['running',fail?'failed':'succeeded']);
  assert.equal(db.requests[1].error,fail?'MICRO_SELECTION_INSUFFICIENT':undefined);
  assert.match(db.queries.at(-1),/pg_advisory_unlock/);
 }
});
test('Directus action installs inactive then connects administrator check and enables flow, never executes it',async()=>{
 let saved;const ops=[],calls=[];
 const api=async(path,method='GET',data)=>{
  calls.push([path,method]);
  if(path.startsWith('/fields'))return ['reservation_request','reserved_pairs','reservation_summary','offer_quantity'].map(field=>({field}));
  if(path.startsWith('/flows?'))return saved?[saved]:[];
  if(path.startsWith('/operations?'))return ops;
  if(path==='/flows'&&method==='POST'){saved=data;assert.equal(data.status,'inactive');return data;}
  if(path==='/operations'&&method==='POST'){ops.push(data);return data;}
  if(path==='/flows/'+flow.id&&method==='PATCH'){saved={...saved,...data};return saved;}
  throw Error('unexpected API action');
 };
 assert.equal((await installArenaRoomReservationAction(api)).flowInstalled,false);
 await assert.rejects(installArenaRoomReservationAction(api,{apply:true}),/API_NOT_READY/);
 assert.equal((await installArenaRoomReservationAction(api,{apply:true,probe:async()=>true})).flowInstalled,true);
 assert.equal(saved.options.location,'item');
 assert.equal(saved.options.requireConfirmation,true);
 assert.equal(saved.operation,operations.find(o=>o.type==='condition').id);
 assert.deepEqual(operations.find(o=>o.type==='condition').options.filter,{$accountability:{admin:{_eq:true}}});
 assert.match(JSON.stringify(ops),/\$env\.AJINE_ARENA_ROOM_RESERVATION_TOKEN/);
 const prior=ops.length;await installArenaRoomReservationAction(api,{apply:true,probe:async()=>true});
 assert.equal(ops.length,prior);assert.equal(calls.some(([p])=>p.includes('/trigger/')),false);
});
