import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacroReservationPostgresPorts} from '../server/macroReservationPostgresPorts.mjs';
const release='11111111-1111-4111-8111-111111111111';
const reservation='22222222-2222-4222-8222-222222222222';
const assignment='33333333-3333-4333-8333-333333333333';
function make({username='macro_reservation_executor_login',database='ajine_nft_postgres',fail=false}={}){
 const calls=[];
 const db={
 async connect(){},
 async end(){},
 async query(sql,args=[]){
  calls.push({sql,args});
  if(sql.includes('current_database()'))return {rows:[{database,username}]};
  if(sql.includes('reserve_macro_unit')){if(fail)throw Error('SUPPLY_EXHAUSTED');return {rows:[{id:reservation}]};}
  if(sql.includes('confirm_macro_unit'))return {rows:[{assignment}]};
  if(sql.includes('FROM ajine_private.macro_reservations'))return {rows:[{reservationId:reservation,registrationId:'reg-1',source:'original_mystery',releaseId:release,rarityTier:'Common',status:'reserved'}]};
  return {rows:[]};
 }};
 return {calls,ports:createMacroReservationPostgresPorts({connectionString:'test-db',clientFactory:()=>db})};
}
test('read-only existing reservation lookup validates executor identity',async()=>{
 const p=make();const r=await p.ports.readExistingReservation({registrationId:'reg-1',source:'original_mystery'});
 assert.equal(r.reservationId,reservation);
 assert.ok(p.calls.some(x=>x.sql==='COMMIT'));
 await assert.rejects(make({username:'ajine_nft_postgres_user'}).ports.readExistingReservation({registrationId:'reg-1',source:'original_mystery'}),/MACRO_EXECUTOR_IDENTITY_MISMATCH/);
});
test('reservation is bound to original source and validated release',async()=>{
 const p=make();const r=await p.ports.reserveUnit({requestId:'original-mystery:reg-1',source:'original_mystery',registrationId:'reg-1',releaseId:release});
 assert.equal(r.reservationId,reservation);
 assert.ok(p.calls.some(x=>x.sql.includes('reserve_macro_unit')));
 await assert.rejects(p.ports.reserveUnit({requestId:'bad',source:'second_chance',registrationId:'reg-1',releaseId:release}),/INVALID_MACRO_RESERVE_REQUEST/);
});
test('confirmation returns durable assignment id',async()=>{
 const p=make();assert.equal(await p.ports.confirmUnit({reservationId:reservation}),assignment);
 await assert.rejects(p.ports.confirmUnit({reservationId:'bad'}),/INVALID_MACRO_CONFIRM_REQUEST/);
});
test('failed reservation rolls transaction back without confirmation',async()=>{
 const p=make({fail:true});
 await assert.rejects(p.ports.reserveUnit({requestId:'original-mystery:reg-1',source:'original_mystery',registrationId:'reg-1',releaseId:release}),/SUPPLY_EXHAUSTED/);
 assert.ok(p.calls.some(x=>x.sql==='ROLLBACK'));
 assert.ok(!p.calls.some(x=>x.sql.includes('confirm_macro_unit')));
});
test('no default connection means adapter cannot execute',async()=>{
 await assert.rejects(createMacroReservationPostgresPorts({connectionString:''}).confirmUnit({reservationId:reservation}),/MACRO_RESERVATION_EXEC_DB_REQUIRED/);
});
