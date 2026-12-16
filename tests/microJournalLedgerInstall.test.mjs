import test from 'node:test';
import assert from 'node:assert/strict';
import {installMicroJournalLedger} from '../scripts/install-micro-journal-ledger.mjs';
function mock(){
 const collections=['Edition_Micro','Micro_Inventory','Micro_Copy_Log'].map(collection=>({collection}));
 const fields=new Map();
 const relations=['Micro_Inventory','Micro_Copy_Log'].map(collection=>({collection,field:'album_edition',related_collection:'Edition_Micro'}));
 const writes=[];
 const api=async(path,method='GET',body)=>{
  if(method!=='GET')writes.push({path,body});
  if(path==='/collections'){if(method==='POST'){collections.push({collection:body.collection});fields.set(body.collection,body.fields);}return collections;}
  if(path==='/relations'){if(method==='POST')relations.push(body);return relations;}
  if(path.startsWith('/fields/')){const list=fields.get(path.slice(8));if(!list)throw Error('MISSING');if(method==='POST')list.push(body);return list;}
  throw Error('UNEXPECTED_ROUTE:'+path);
 };
 return {api,writes,collections,fields,relations};
}
test('dry run is read-only and needs both report collections',async()=>{
 const m=mock();const r=await installMicroJournalLedger(m.api);
 assert.equal(r.collections.length,2);assert.equal(m.writes.length,0);assert.equal(r.balancesInitialized,false);
});
test('apply establishes both edition links and journal-to-ledger link, with no data writes',async()=>{
 const m=mock();const r=await installMicroJournalLedger(m.api,{apply:true});
 assert.equal(r.verified,true);assert.equal(r.journalEntriesCreated,false);
 assert.ok(m.relations.some(x=>x.collection==='Micro_Ledger'&&x.field==='journal_entry'&&x.related_collection==='Micro_Journal'));
 assert.equal(m.relations.filter(x=>x.related_collection==='Edition_Micro').length,4);
 assert.ok(m.writes.every(w=>!w.path.startsWith('/items')));
 const n=m.writes.length;await installMicroJournalLedger(m.api,{apply:true});assert.equal(m.writes.length,n);
});
test('missing existing edition link blocks before any writes',async()=>{
 const m=mock();m.relations.pop();await assert.rejects(installMicroJournalLedger(m.api,{apply:true}),/MICRO_EDITION_LINK_REQUIRED/);assert.equal(m.writes.length,0);
});
