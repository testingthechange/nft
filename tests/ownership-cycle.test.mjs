import test from 'node:test';
import assert from 'node:assert/strict';
import {runOwnershipCycle} from '../scripts/run-ownership-cycle.mjs';
const bid='55b5c073-7cb7-4e9d-874c-64b27802bdd8';
const enabled={AJINE_OWNERSHIP_AUTOMATION_ENABLED:'true',AJINE_AMOY_TRANSFER_WORKER_ENABLED:'true',
 AJINE_AMOY_TRANSFER_EXECUTE:'RECORD_ONE_AMOY_TRANSFER',AJINE_DIRECTUS_TOKEN:'unit-test'};
function db(rows){return async fn=>fn({query:async sql=>{assert.match(sql,/status='confirmed'/);return {rows};}})}
test('disabled unless deliberately enabled',async()=>{
 await assert.rejects(()=>runOwnershipCycle({env:{},process:async()=>{throw Error('not invoked')}}),/OWNERSHIP_AUTOMATION_DISABLED/);
});
test('does not touch database without signer authorization',async()=>{
 await assert.rejects(()=>runOwnershipCycle({env:{...enabled,AJINE_AMOY_TRANSFER_EXECUTE:''},dbRunner:async()=>{throw Error('not invoked')}}),/BLOCKCHAIN_EXECUTION_DISABLED/);
});
test('confirmed and already-updated record is skipped',async()=>{
 let writes=0;
 const r=await runOwnershipCycle({env:enabled,dbRunner:db([{bid_id:bid}]),
  process:async()=>({processed:0}),preflight:async()=>({polygonVerified:true,directusOwnerState:'already_updated'}),
  writeback:async()=>{writes++;}});
 assert.equal(writes,0);assert.equal(r.owner.updated,false);
});
test('executes exactly one guarded Directus writeback',async()=>{
 let writes=0;
 const r=await runOwnershipCycle({env:enabled,dbRunner:db([{bid_id:bid}]),
  process:async()=>({processed:1,confirmed:true}),
  preflight:async()=>({polygonVerified:true,directusOwnerState:'ready'}),
  writeback:async(id,{env})=>{assert.equal(id,bid);assert.equal(env.AJINE_DIRECTUS_OWNER_WRITE_BID,bid);
   assert.equal(env.AJINE_DIRECTUS_OWNER_WRITE_CONFIRM,'TRANSFER_CONFIRMED_COPY');writes++;return {updated:true};}});
 assert.equal(writes,1);assert.equal(r.owner.updated,true);
});
test('aborts before writeback if chain fails',async()=>{
 let writes=0;
 await assert.rejects(()=>runOwnershipCycle({env:enabled,dbRunner:db([{bid_id:bid}]),
 process:async()=>({processed:1,confirmed:false}),writeback:async()=>{writes++;}}),/CHAIN_UNCONFIRMED_STOP/);
 assert.equal(writes,0);
});
test('blocks shared signer',async()=>{
 await assert.rejects(()=>runOwnershipCycle({env:{...enabled,AJINE_AMOY_MINT_ENABLED:'true'}}),/SHARED_SIGNER_ACTIVE/);
});

test('default worker invocation fails closed without initialization error',async()=>{
 await assert.rejects(()=>runOwnershipCycle(),/OWNERSHIP_AUTOMATION_DISABLED/);
});
