import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareVerifiedArenaRoomIds} from '../server/macroArenaRoomIds.mjs';
const p={schemaVersion:'arena.second-chance.directus-proposal.v1',campaignId:1,dropExecutionId:'test',assigned:false,issued:false,inventoryChanged:false,secondChanceSelected:2,selections:[{},{}]};
test('dry run does not register IDs',async()=>{
 const r=await prepareVerifiedArenaRoomIds(1,{readProposal:async()=>p,prepareIds:()=>{throw Error('unexpected write')}});
 assert.equal(r.count,2);assert.equal(r.registered,false);
});
test('explicit apply forwards verified quantity',async()=>{
 const r=await prepareVerifiedArenaRoomIds(1,{apply:true,readProposal:async()=>p,prepareIds:async req=>{assert.deepEqual(req,{roomId:'1:test',count:2});return {registered:true,inventoryChanged:false};}});
 assert.equal(r.registered,true);assert.equal(r.distributionActive,false);
});
test('rejects mismatched campaign',async()=>assert.rejects(prepareVerifiedArenaRoomIds(2,{readProposal:async()=>p}),/INVALID_VERIFIED/));
