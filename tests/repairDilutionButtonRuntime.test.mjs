import test from 'node:test';
import assert from 'node:assert/strict';
import {dilutionManualControl as t} from '../server/dilutionManualControlRetirement.mjs';
import {planDilutionButtonRuntimeRepair,repairDilutionButtonRuntime} from '../server/repairDilutionButtonRuntime.mjs';
const flow={id:t.id,name:t.name,status:'active',trigger:'manual',operation:t.operation,options:{collections:[t.collection],location:'item',requireSelection:true,requireConfirmation:true,async:false}};
const old={id:t.operation,flow:t.id,type:'item-update',resolve:null,reject:null,options:{collection:t.collection,permissions:'$trigger',emitEvents:false,key:'{{ $trigger.keys }}',payload:{allocation_status:'serial_submitted'}}};
test('repair only changes the selected-record key path, preserving triggering user and queue-only payload',()=>{
 const fixed=planDilutionButtonRuntimeRepair(flow,old);
 assert.deepEqual(fixed,{...old.options,key:'{{ $trigger.body.keys }}'});
 assert.deepEqual(planDilutionButtonRuntimeRepair(flow,{...old,options:fixed}),fixed);
 for(const op of [{...old,options:{...old.options,permissions:'$full'}},{...old,options:{...old.options,query:{filter:{}}}},{...old,options:{...old.options,payload:{allocation_status:'confirmed'}}},{...old,resolve:'another-operation'}])assert.throws(()=>planDilutionButtonRuntimeRepair(flow,op),/REVIEW_REQUIRED/);
 assert.throws(()=>planDilutionButtonRuntimeRepair({...flow,options:{...flow.options,requireSelection:false}},old),/REVIEW_REQUIRED/);
});
test('apply saves the exact existing operation through API even on replay, and never calls the trigger',async()=>{
 let op=structuredClone(old);const calls=[];
 const fetcher=async(url,req)=>{
  const path=new URL(url).pathname;calls.push([req.method,path]);assert.equal(req.headers.Authorization,'Bearer mock-token');
  if(path==='/flows/'+t.id){assert.equal(req.method,'GET');return Response.json({data:flow});}
  if(path==='/operations/'+t.operation){
   if(req.method==='PATCH')op={...op,options:JSON.parse(req.body).options};
   else assert.equal(req.method,'GET');
   return Response.json({data:op});
  }
  throw Error('UNEXPECTED_API_CALL');
 };
 const pre=await repairDilutionButtonRuntime({token:'mock-token',fetcher});assert.equal(pre.apiSavePerformed,false);assert.equal(calls.length,2);
 const result=await repairDilutionButtonRuntime({token:'mock-token',fetcher,apply:true});
 assert.equal(result.apiSavePerformed,true);assert.equal(result.requestChanged,false);assert.equal(result.inventoryChanged,false);assert.equal(op.options.key,'{{ $trigger.body.keys }}');
 await repairDilutionButtonRuntime({token:'mock-token',fetcher,apply:true});
 assert.equal(calls.filter(x=>x[0]==='PATCH').length,2);assert.ok(calls.every(x=>!x[1].includes('/trigger/')));
});
