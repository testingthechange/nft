import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareMacroRoomSecondChanceIds} from '../server/macroRoomSecondChanceIds.mjs';
import {generateSecondChanceIds} from '../server/secondChanceIdGenerator.mjs';
const secret='test-secret-only-12345678901234567890';
const register=async(req)=>({...generateSecondChanceIds(req,{secret}),registered:true,issued:true});
test('Macro requests exactly twenty IDs and no inventory mutation',async()=>{
 const a=await prepareMacroRoomSecondChanceIds({roomId:'beta-1',count:20},{secret,register});
 assert.equal(a.ids.length,20);assert.equal(new Set(a.ids).size,20);assert.equal(a.inventoryChanged,false);assert.equal(a.rewardsAssigned,false);
 const b=await prepareMacroRoomSecondChanceIds({roomId:'beta-1',count:20},{secret,register});
 assert.deepEqual(a.ids,b.ids);
 const c=await prepareMacroRoomSecondChanceIds({roomId:'beta-2',count:20},{secret,register});
 assert.ok(c.ids.every(id=>!a.ids.includes(id)));
});
test('rejects invalid room or quantity',async()=>{
 await assert.rejects(prepareMacroRoomSecondChanceIds({roomId:'',count:20},{secret,register}),/ROOM_ID/);
 await assert.rejects(prepareMacroRoomSecondChanceIds({roomId:'beta',count:-1},{secret,register}),/INVALID_MACRO/);
});
test('rejects inconsistent registry response',async()=>{
 await assert.rejects(prepareMacroRoomSecondChanceIds({roomId:'beta',count:20},{secret,register:async()=>({registered:true})}),/RECONCILIATION/);
});
