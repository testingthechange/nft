import test from 'node:test';
import assert from 'node:assert/strict';
import {latestConfirmedTransfersSql} from '../server/latestConfirmedTransfers.mjs';
import {runOwnershipCycle} from '../scripts/run-ownership-cycle.mjs';
import {previewOwnershipCycle} from '../scripts/preview-ownership-cycle.mjs';

const oldBid='55b5c073-7cb7-4e9d-874c-64b27802bdd8';
const latestBid='245b210b-a46e-413b-9c5c-e37fd2dfaa33';
const env={AJINE_OWNERSHIP_AUTOMATION_ENABLED:'true',
 AJINE_AMOY_TRANSFER_WORKER_ENABLED:'true',AJINE_AMOY_TRANSFER_EXECUTE:'RECORD_ONE_AMOY_TRANSFER',AJINE_DIRECTUS_TOKEN:'test'};
test('SQL selects latest confirmed transfer for each copy, not old resales',()=>{
 assert.match(latestConfirmedTransfersSql,/DISTINCT ON \(q\.registration_id\)/);
 assert.match(latestConfirmedTransfersSql,/q\.confirmed_at DESC/);
 assert.match(latestConfirmedTransfersSql,/q\.transaction_hash IS NOT NULL/);
 assert.match(latestConfirmedTransfersSql,/q\.confirmed_at IS NOT NULL/);
});
test('scheduler skips older sale and checks only latest confirmed ownership',async()=>{
 const seen=[];
 const dbRunner=async fn=>fn({query:async(sql)=>{
  assert.equal(sql,latestConfirmedTransfersSql);
  return {rows:[{bid_id:latestBid}]};
 }});
 const result=await runOwnershipCycle({env,dbRunner,process:async()=>({processed:0}),preflight:async id=>{
  seen.push(id);return {ok:true,polygonVerified:true,directusOwnerState:'already_updated'};
 },writeback:async()=>{throw Error('NO_WRITE_EXPECTED');}});
 assert.deepEqual(seen,[latestBid]);
 assert.equal(result.owner.updated,false);
 assert.notEqual(seen[0],oldBid);
});
test('read-only preview checks current sale only',async()=>{
 const dbRunner=async fn=>fn({query:async sql=>{
  if(sql==='BEGIN READ ONLY'||sql==='ROLLBACK')return {rows:[]};
  if(sql.includes('count(*)'))return {rows:[{total:0}]};
  assert.equal(sql,latestConfirmedTransfersSql);return {rows:[{bid_id:latestBid}]};
 }});
 const seen=[];
 const result=await previewOwnershipCycle({dbRunner,preflight:async id=>{
  seen.push(id);return {ok:true,polygonVerified:true,directusOwnerState:'already_updated'};
 }});
 assert.deepEqual(seen,[latestBid]);
 assert.equal(result.alreadySynchronized,1);
 assert.equal(result.pendingPolygonTransfers,0);
});
