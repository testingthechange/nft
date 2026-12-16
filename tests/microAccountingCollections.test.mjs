import test from 'node:test';
import assert from 'node:assert/strict';
import {installMicroAccountingCollections} from '../scripts/install-micro-accounting-collections.mjs';
function mock(){
 const collections=[{collection:'Edition_Micro'}];
 const fields=new Map([['Edition_Micro',['album_campaign','edition_number','edition_quantity','first_copy_number','last_copy_number'].map(field=>({field}))]]);
 const relations=[],writes=[];
 const api=async(path,method='GET',body)=>{
  if(method!=='GET')writes.push({path,body});
  if(path==='/collections'){if(method==='POST'){collections.push({collection:body.collection});fields.set(body.collection,body.fields);}return collections;}
  if(path==='/relations'){if(method==='POST')relations.push(body);return relations;}
  if(path.startsWith('/fields/')){const list=fields.get(path.slice(8));if(!list)throw Error('MISSING');if(method==='POST')list.push(body);return list;}
  throw Error('UNEXPECTED_ROUTE:'+path);
 };
 return {api,writes,fields,collections,relations};
}
test('dry-run does not create data or schema',async()=>{
 const m=mock(),r=await installMicroAccountingCollections(m.api);
 assert.equal(m.writes.length,0);assert.equal(r.collections.length,2);assert.equal(r.balancesInitialized,false);
});
test('apply creates both read-only reporting collections and is idempotent',async()=>{
 const m=mock(),r=await installMicroAccountingCollections(m.api,{apply:true});
 assert.equal(r.verified,true);assert.equal(r.allocationChanged,false);
 assert.equal(m.relations.length,2);assert.ok(m.writes.every(w=>!w.path.startsWith('/items')));
 const count=m.writes.length;await installMicroAccountingCollections(m.api,{apply:true});assert.equal(m.writes.length,count);
});
test('missing edition schema blocks before writes',async()=>{
 const m=mock();m.fields.set('Edition_Micro',[]);
 await assert.rejects(installMicroAccountingCollections(m.api,{apply:true}),/EDITION_MICRO_SCHEMA_INCOMPLETE/);assert.equal(m.writes.length,0);
});
