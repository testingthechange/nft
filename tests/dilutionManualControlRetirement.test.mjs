import test from 'node:test';
import assert from 'node:assert/strict';
import {dilutionManualControl as target,planDilutionManualControlRetirement as plan} from '../server/dilutionManualControlRetirement.mjs';
const row={id:target.id,name:target.name,status:'active',trigger:'manual',options:{collections:[target.collection],location:'item'},
 operation_id:target.operation,type:'item-update',operation_options:{collection:target.collection,permissions:'$trigger',emitEvents:false,key:'{{ $trigger.keys }}',payload:{allocation_status:'serial_submitted'}}};
test('the verified manual control is the only retirement target',()=>{
 assert.deepEqual(plan([row]),{active:1,found:1,ids:[target.id]});
});
test('inactive or already absent control is idempotent',()=>{
 assert.deepEqual(plan([{...row,status:'inactive'}]),{active:0,found:1,ids:[]});
 assert.deepEqual(plan([]),{active:0,found:0,ids:[]});
});
test('unrecognized second flow or changed operation is held instead of removing unrelated controls',()=>{
 for(const rows of [[row,{...row,id:'unknown'}],[{...row,id:'unknown'}],[{...row,trigger:'event'}],[{...row,options:{collections:['unrelated'],location:'item'}}],[{...row,operation_options:{...row.operation_options,payload:{allocation_status:'confirmed'}}}]])assert.throws(()=>plan(rows),/CONTROL_REVIEW_REQUIRED/);
});

test('independent restore reactivates the existing exact saved flow only',async()=>{
 const {planIndependentDilutionControlRestore:restore}=await import('../server/dilutionManualControlRetirement.mjs');
 assert.deepEqual(restore([{...row,status:'inactive'}]),{found:1,active:0,reactivate:[target.id]});
 assert.deepEqual(restore([row]),{found:1,active:1,reactivate:[]});
 assert.throws(()=>restore([]),/SAVED_CONTROL_REQUIRED/);
 assert.throws(()=>restore([row,{...row,id:'unknown'}]),/CONTROL_REVIEW_REQUIRED/);
});
