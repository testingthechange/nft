import test from 'node:test';
import assert from 'node:assert/strict';
import {processOneQueuedTransfer} from '../scripts/process-amoy-transfer-queue.mjs';
const bid='55b5c073-7cb7-4e9d-874c-64b27802bdd8';
test('worker disabled by default',async()=>{
 await assert.rejects(()=>processOneQueuedTransfer({env:{},dbRunner:async()=>{throw Error('must not query')}}),/TRANSFER_WORKER_DISABLED/);
});
test('worker only reads queue when explicitly enabled',async()=>{
 let called=0;
 const result=await processOneQueuedTransfer({env:{AJINE_AMOY_TRANSFER_WORKER_ENABLED:'true',AJINE_AMOY_TRANSFER_EXECUTE:'RECORD_ONE_AMOY_TRANSFER'},dbRunner:async fn=>fn({query:async(sql)=>{assert.match(sql,/status='pending'/);return {rows:[]}}}),record:async()=>{called++;}});
 assert.equal(result.processed,0);assert.equal(called,0);
});
test('one queued transfer invokes guarded executor exactly once',async()=>{
 let called=0;
 const result=await processOneQueuedTransfer({env:{AJINE_AMOY_TRANSFER_WORKER_ENABLED:'true',AJINE_AMOY_TRANSFER_EXECUTE:'RECORD_ONE_AMOY_TRANSFER'},dbRunner:async fn=>fn({query:async()=>({rows:[{bid_id:bid}]})}),record:async(id)=>{assert.equal(id,bid);called++;return {tokenId:'4',transactionHash:'0xabc',confirmed:true};}});
 assert.equal(called,1);assert.equal(result.confirmed,true);
});
test('shared mint signer prevents automatic recording',async()=>{
 await assert.rejects(()=>processOneQueuedTransfer({env:{AJINE_AMOY_TRANSFER_WORKER_ENABLED:'true',AJINE_AMOY_TRANSFER_EXECUTE:'RECORD_ONE_AMOY_TRANSFER',AJINE_AMOY_MINT_ENABLED:'true'},dbRunner:async()=>{throw Error('must not query')}}),/SHARED_SIGNER_ACTIVE/);
});
