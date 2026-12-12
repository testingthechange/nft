import test from 'node:test';
import assert from 'node:assert/strict';
import {buildNftGatheringBoard} from '../server/nftGatheringBoard.mjs';
import {connectSecondChanceGatheringBoard} from '../server/secondChanceGatheringConnection.mjs';

const verifiedRegistration={verified:true,record:{
 registration_id:'reg-101',album_id:'ALBUM-TEST',album_copy_number:'COPY-TEST-1'
}};
const valid={enabled:false,distribution_percentage:'0.00',inventory_source:'global_macro_universe',maximum_extra_cards_per_album:1,total_distributed:0};
const options={token:'test-token',fetchImpl:async()=>({ok:true,json:async()=>({data:valid})})};

test('verified gathering connects to second chance frame without mutation',async()=>{
 const original=buildNftGatheringBoard({verifiedRegistration});
 const output=await connectSecondChanceGatheringBoard(original,options);
 assert.equal(output.groups.secondChance.schemaVersion,'second-chance.gathering.return.v1');
 assert.deepEqual(output.groups.secondChance.identity,original.identity);
 assert.equal(output.groups.secondChance.assigned,false);
 assert.equal(output.groups.secondChance.eligibilityEvaluated,false);
 assert.equal(output.groups.secondChance.inventoryChanged,false);
 assert.equal(output.groups.secondChance.configuration.enabled,false);
 assert.equal(original.groups.secondChance,undefined);
 assert.equal(output.groups.registration,original.groups.registration);
});
test('rejects mock and unverified gathering boards',async()=>{
 for(const board of [buildNftGatheringBoard(),buildNftGatheringBoard({mockRegistration:{accepted:true,record:verifiedRegistration.record}})]){
  await assert.rejects(()=>connectSecondChanceGatheringBoard(board,options),/VERIFIED_GATHERING_REQUIRED/);
 }
});
test('rejects registration mismatch and duplicate connection',async()=>{
 const original=buildNftGatheringBoard({verifiedRegistration});
 const wrong={...original,identity:{...original.identity,copyNumber:'COPY-WRONG'}};
 await assert.rejects(()=>connectSecondChanceGatheringBoard(wrong,options),/SECOND_CHANCE_REGISTRATION_MISMATCH/);
 const once=await connectSecondChanceGatheringBoard(original,options);
 await assert.rejects(()=>connectSecondChanceGatheringBoard(once,options),/SECOND_CHANCE_ALREADY_CONNECTED/);
});
