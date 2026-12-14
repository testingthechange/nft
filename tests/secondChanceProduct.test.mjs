import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSecondChanceProducts} from '../server/secondChanceProduct.mjs';
const secret='test-only-secret-'.repeat(3);
test('10 common then 10 normal produce 10 unique paired products',async()=>{
 const calls=[];
 const result=await prepareSecondChanceProducts({orderId:'mock',count:10,secret,requestMacro:async r=>{
 calls.push(r);return {requestId:r.requestId,cards:Array.from({length:r.count},(_,i)=>({cardRef:r.requestId+':'+i,reserved:true,rarity:r.selection==='common'?'Common':'Rare'}))};
 }});
 assert.deepEqual(calls.map(r=>[r.count,r.selection]),[[10,'common'],[10,'normal']]);
 assert.equal(result.productCount,10);assert.equal(result.reservedInventoryUnits,20);
 assert.equal(new Set(result.products.map(p=>p.secondChanceSerial)).size,10);
 assert.equal(new Set(result.products.flatMap(p=>[p.baseCardRef,p.bonusCardRef])).size,20);
 assert.equal(result.issued,false);
});
test('invalid base prevents bonus request',async()=>{
 let calls=0;
 await assert.rejects(prepareSecondChanceProducts({orderId:'mock',count:10,secret,requestMacro:async r=>{calls++;return {requestId:r.requestId,cards:[]};}}),/INVALID_MACRO_BATCH/);
 assert.equal(calls,1);
});
