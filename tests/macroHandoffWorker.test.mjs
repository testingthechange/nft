import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacroHandoffQueueReader,createMacroHandoffWorker} from '../server/macroHandoffWorker.mjs';
test('default worker never polls or executes',async()=>{
 let calls=0;
 const worker=createMacroHandoffWorker({readQueued:async()=>{calls++;return ['reg1'];},processHandoff:async()=>{calls++;}});
 assert.deepEqual(await worker.tick(),{status:'disabled',processed:0});
 assert.deepEqual(worker.start(),{status:'disabled'});
 assert.equal(calls,0);
});
test('explicitly enabled worker processes queue exactly once per tick',async()=>{
 const processed=[];
 const worker=createMacroHandoffWorker({enabled:true,executeEnabled:true,
  readQueued:async()=>['reg1','reg2'],processHandoff:async({registrationId})=>{processed.push(registrationId);return {status:'awaiting_assembly'};}});
 assert.deepEqual(await worker.tick(),{status:'processed',processed:2,errors:0});
 assert.deepEqual(processed,['reg1','reg2']);
});
test('queue rejects duplicate IDs',async()=>{
 const worker=createMacroHandoffWorker({enabled:true,executeEnabled:true,
  readQueued:async()=>['reg1','reg1'],processHandoff:async()=>{throw Error('MUST_NOT_RUN');}});
 assert.deepEqual(await worker.tick(),{status:'error',processed:0,errors:1});
});
test('per-registration failures do not stop later handoffs',async()=>{
 const done=[];
 const worker=createMacroHandoffWorker({enabled:true,executeEnabled:true,readQueued:async()=>['bad','good'],
  processHandoff:async({registrationId})=>{if(registrationId==='bad')throw Error('boom');done.push(registrationId);}});
 assert.deepEqual(await worker.tick(),{status:'processed',processed:1,errors:1});
 assert.deepEqual(done,['good']);
});
test('read-only queue validates dedicated DB login and limits',async()=>{
 const sqls=[];
 const db={async connect(){},async end(){},async query(sql,args=[]){
  sqls.push({sql,args});
  if(sql.includes('current_database()'))return {rows:[{database:'ajine_nft_postgres',username:'macro_handoff_executor_login'}]};
  if(sql.includes('FROM ajine_private.macro_original_mint_handoffs'))return {rows:[{registrationId:'reg1'}]};
  return {rows:[]};
 }};
 const reader=createMacroHandoffQueueReader({connectionString:'db',clientFactory:()=>db});
 assert.deepEqual(await reader({limit:1}),['reg1']);
 assert.ok(sqls.some(q=>q.sql==='BEGIN READ ONLY'));
 assert.ok(sqls.some(q=>q.sql.includes('LIMIT $1')&&q.args[0]===1));
 await assert.rejects(reader({limit:100}),/INVALID_HANDOFF_QUEUE_LIMIT/);
});
test('worker lifecycle start and stop are idempotent',()=>{
 let scheduled=0,stopped=0;const worker=createMacroHandoffWorker({enabled:true,executeEnabled:true,
  readQueued:async()=>[],processHandoff:async()=>{},setIntervalFn:()=>{scheduled++;return 1;},clearIntervalFn:()=>{stopped++;}});
 assert.equal(worker.start().status,'started');
 assert.equal(worker.start().status,'already_started');
 assert.equal(worker.stop().status,'stopped');
 assert.equal(scheduled,1);assert.equal(stopped,1);
});
