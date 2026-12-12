import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSecondChanceMacroAssignment as prepare} from '../server/secondChanceMacroAssignmentFrame.mjs';
const ids=['SC-'+'A'.repeat(64),'SC-'+'B'.repeat(64)];
const registered={registered:true,requestId:'room-1',count:2,ids};
const assignments=ids.map((secondChanceId,i)=>({source:'macro',requestId:'room-1',secondChanceId,originalLoser:true,allocationConfirmed:true,originalCardId:'original-'+i,rewardCardId:'reward-'+i,rewardRarity:'Common',allocationRef:'allocation-'+i}));
test('maps Macro assignment to existing registry IDs without writes',()=>{
 const r=prepare({registered,assignments});
 assert.equal(r.records.length,2);assert.equal(r.records[0].reward_mystery_card_id,'reward-0');assert.equal(r.registryWritten,false);assert.equal(r.inventoryChanged,false);
});
test('rejects incomplete batches and duplicate cards',()=>{
 assert.throws(()=>prepare({registered,assignments:assignments.slice(0,1)}));
 assert.throws(()=>prepare({registered,assignments:[assignments[0],{...assignments[1],rewardCardId:'reward-0'}]}),/DUPLICATE/);
});
test('rejects unconfirmed or non-Macro assignments',()=>{
 for(const patch of [{source:'second-chance'},{allocationConfirmed:false},{originalLoser:false}])assert.throws(()=>prepare({registered,assignments:[{...assignments[0],...patch},assignments[1]]}));
});
