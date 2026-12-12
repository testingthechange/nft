import test from 'node:test';
import assert from 'node:assert/strict';
import {registerSecondChanceIds} from '../server/secondChanceIdRegistry.mjs';
const request={source:'macro',requestId:'test-drop',count:20};
function fixture(){
 let rows=[],writes=0;
 const options={secret:'test-secret-at-least-32-characters',token:'test',fetchImpl:async(url,o)=>{
 if(o.method==='POST'){writes++;rows=JSON.parse(o.body);return {ok:true};}
 const offset=Number(new URL(url).searchParams.get('offset'));
 return {ok:true,json:async()=>({data:rows.slice(offset,offset+100)})};
 }};
 return {options,writes:()=>writes};
}
test('registers and reads back exact IDs before returning, retry does not write',async()=>{
 const f=fixture();
 const a=await registerSecondChanceIds(request,f.options);
 assert.equal(a.ids.length,20);assert.equal(a.registered,true);assert.equal(a.inventoryChanged,false);
 assert.deepEqual(await registerSecondChanceIds(request,f.options),a);
 assert.equal(f.writes(),1);
 await assert.rejects(()=>registerSecondChanceIds({...request,count:21},f.options),/CONFLICT/);
});
test('zero quantity writes nothing',async()=>{
 const f=fixture();assert.equal((await registerSecondChanceIds({...request,count:0},f.options)).ids.length,0);assert.equal(f.writes(),0);
});
test('failed write does not return IDs',async()=>{
 const f=fixture();const fetchImpl=f.options.fetchImpl;
 f.options.fetchImpl=(url,o)=>o.method==='POST'?Promise.resolve({ok:false}):fetchImpl(url,o);
 await assert.rejects(()=>registerSecondChanceIds(request,f.options),/WRITE_FAILED/);
});
