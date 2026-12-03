import test from 'node:test';
import assert from 'node:assert/strict';
import {runCopy25Once,APPROVED_BID} from '../scripts/run-copy25-once.mjs';

const base={AJINE_COPY25_ONESHOT_CONFIRM:'EXECUTE_COPY25_AMOY_TEST',AJINE_COPY25_ONESHOT_BID:APPROVED_BID,AJINE_OWNERSHIP_AUTOMATION_ENABLED:'false'};
test('one-shot executor refuses absent manual confirmation',async()=>{
 await assert.rejects(runCopy25Once({env:{}}),/ONE_SHOT_CONFIRMATION_REQUIRED/);
});
test('one-shot executor refuses wrong transfer ID',async()=>{
 await assert.rejects(runCopy25Once({env:{...base,AJINE_COPY25_ONESHOT_BID:'wrong'}}),/WRONG_TEST_BID/);
});
test('one-shot executor requires disabled scheduled automation',async()=>{
 await assert.rejects(runCopy25Once({env:{...base,AJINE_OWNERSHIP_AUTOMATION_ENABLED:'true'}}),/SCHEDULED_AUTOMATION_MUST_BE_DISABLED/);
});
test('one-shot executor refuses a different or ambiguous pending queue without signing',async()=>{
 let attempted=false;
 const dbRunner=async fn=>fn({query:async()=>({rows:[{bid_id:'00000000-0000-4000-8000-000000000000'}]})});
 await assert.rejects(runCopy25Once({env:base,dbRunner,record:async()=>{attempted=true;}}),/ONE_SHOT_QUEUE_NOT_READY/);
 assert.equal(attempted,false);
});
test('one-shot executor confirms polygon, directus and exact bid',async()=>{
 const row={bid_id:APPROVED_BID,registration_id:'25',copy_number:'COPY-BETA-25',status:'pending',released_at:'yes',held_at:'yes',payment_sent_at:'yes',seller_id:'seller',buyer_id:'buyer'};
 const dbRunner=async fn=>fn({query:async()=>({rows:[row]})});
 const result=await runCopy25Once({env:base,dbRunner,record:async(id)=>({confirmed:true,bidId:id,transactionHash:'0xtest'}),preflight:async()=>({ok:true,readOnly:true,polygonVerified:true,directusOwnerState:'ready'}),writeback:async()=>({updated:true,directusVerified:true,polygonVerified:true})});
 assert.equal(result.ok,true);
 assert.equal(result.polygonConfirmed,true);
 assert.equal(result.updated,true);
});
