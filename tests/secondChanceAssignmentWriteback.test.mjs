import test from 'node:test';
import assert from 'node:assert/strict';
import {writeSecondChanceAssignments as write} from '../server/secondChanceAssignmentWriteback.mjs';
const secondChanceId='SC-'+'A'.repeat(64);
const input={registered:{registered:true,requestId:'room-1',count:1,ids:[secondChanceId]},assignments:[{source:'macro',requestId:'room-1',secondChanceId,originalLoser:true,allocationConfirmed:true,originalCardId:'original',rewardCardId:'reward',rewardRarity:'Common',allocationRef:'allocation'}]};
function fixture(){
 let row={id:1,second_chance_id:secondChanceId,macro_request_id:'room-1',status:'generated'},writes=0;
 const options={token:'test',verifyAllocation:async()=>true,fetchImpl:async(url,o)=>{
 if(o.method==='PATCH'){writes++;row={...row,...JSON.parse(o.body)[0]};}
 return {ok:true,json:async()=>({data:[row]})};
 }};
 return {options,writes:()=>writes};
}
test('updates existing ID and verifies readback; identical retry does not write',async()=>{
 const f=fixture();assert.equal((await write(input,f.options)).assigned,1);
 assert.equal((await write(input,f.options)).registryWritten,true);assert.equal(f.writes(),1);
});
test('rejects unverified allocation without writes',async()=>{
 const f=fixture();await assert.rejects(()=>write(input,{...f.options,verifyAllocation:async()=>false}),/NOT_VERIFIED/);assert.equal(f.writes(),0);
});
test('rejects changed assignment on retry',async()=>{
 const f=fixture();await write(input,f.options);
 await assert.rejects(()=>write({...input,assignments:[{...input.assignments[0],rewardCardId:'other'}]},f.options),/CONFLICT/);assert.equal(f.writes(),1);
});
