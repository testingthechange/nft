import test from 'node:test';
import assert from 'node:assert/strict';
import {generateSecondChanceIds} from '../server/secondChanceIdGenerator.mjs';
const options={secret:'test-only-secret-at-least-32-characters'};
const request={source:'macro',requestId:'drop-1',count:20};
test('returns exactly the Macro requested quantity, without inventory changes',()=>{
 for(const count of [0,10,20,40,100]){
 const result=generateSecondChanceIds({...request,count},options);
 assert.equal(result.ids.length,count);
 assert.equal(new Set(result.ids).size,count);
 assert.equal(result.inventoryChanged,false);
 assert.equal(result.issued,false);
 }
});
test('stable retry and separate request namespaces',()=>{
 const a=generateSecondChanceIds(request,options);
 assert.deepEqual(a,generateSecondChanceIds(request,options));
 const b=generateSecondChanceIds({...request,requestId:'drop-2'},options);
 assert.equal(new Set([...a.ids,...b.ids]).size,40);
});
test('reject invalid requests',()=>{
 for(const bad of [{source:'micro'},{count:-1},{count:1.5},{requestId:''}])
 assert.throws(()=>generateSecondChanceIds({...request,...bad},options),/INVALID_MACRO_ID_REQUEST/);
});
