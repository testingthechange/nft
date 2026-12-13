import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacroHandoffPostgresStore} from '../server/macroHandoffPostgresStore.mjs';
const assignment='33333333-3333-4333-8333-333333333333';
function fixture({user='macro_handoff_executor_login',found=true,confirmed=true}={}){
 const queries=[];
 let state='pending';
 const db={async connect(){},async end(){},async query(sql,args=[]){
  queries.push({sql,args});
  if(sql.includes('current_database()'))return {rows:[{database:'ajine_nft_postgres',username:user}]};
  if(sql.includes('FOR UPDATE'))return {rows:found?[{registrationId:'reg1',albumId:'album',copyNumber:'copy1',purchaseMode:'standard',state}]:[]};
  if(sql.includes('UPDATE ajine_private.macro_original_mint_handoffs')){if(!confirmed)return {rows:[]};state='completed';return {rows:[{registration_id:'reg1'}]};}
  return {rows:[]};
 }};
 return {queries,store:createMacroHandoffPostgresStore({connectionString:'test',clientFactory:()=>db})};
}
test('locks existing handoff and commits only confirmed matching assignment',async()=>{
 const f=fixture();
 const result=await f.store.withLockedHandoff('reg1',async h=>{
  assert.equal(h.purchaseMode,'standard');
  await f.store.markCompleted({registrationId:'reg1',assignmentRef:assignment});
  return 'done';
 });
 assert.equal(result,'done');
 assert.ok(f.queries.some(q=>q.sql.includes('FOR UPDATE')));
 assert.ok(f.queries.some(q=>q.sql.includes('macro_reservations m') && q.sql.includes('m.assignment_ref=$2::uuid')));
 assert.ok(f.queries.some(q=>q.sql==='COMMIT'));
});
test('rejects completion without active lock',async()=>{
 const f=fixture();
 await assert.rejects(f.store.markCompleted({registrationId:'reg1',assignmentRef:assignment}),/HANDOFF_LOCK_REQUIRED/);
});
test('does not allow completion for missing confirmed assignment; rolls back',async()=>{
 const f=fixture({confirmed:false});
 await assert.rejects(f.store.withLockedHandoff('reg1',async()=>f.store.markCompleted({registrationId:'reg1',assignmentRef:assignment})),/MACRO_HANDOFF_CONFIRMATION_MISMATCH/);
 assert.ok(f.queries.some(q=>q.sql==='ROLLBACK'));
});
test('fails closed if database user differs',async()=>{
 const f=fixture({user:'ajine_nft_postgres_user'});
 await assert.rejects(f.store.withLockedHandoff('reg1',async()=>1),/MACRO_HANDOFF_EXECUTOR_IDENTITY_MISMATCH/);
});
test('missing row remains not found to processor',async()=>{
 const f=fixture({found:false});
 assert.equal(await f.store.withLockedHandoff('reg1',async h=>h),null);
});
