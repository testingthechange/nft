import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacroHandoffProcessor} from '../server/macroHandoffProcessor.mjs';
function make({state='pending',assembly='assembled',wrongAssignment=false}={}){
 const events=[];
 const handoff={registrationId:'r12',albumId:'album-a',copyNumber:'copy-12',purchaseMode:'standard',state};
 const store={
  withLockedHandoff:async(id,fn)=>{events.push('lock');return fn(handoff);},
  markCompleted:async payload=>{events.push(['complete',payload]);}
 };
 const executeOriginal=async()=>{events.push('assign');return {registrationId:'r12',albumId:'album-a',copyNumber:'copy-12',assignmentRef:'assignment-x'};};
 const readAssembly=async()=>{events.push('assembly');return {status:assembly,registrationId:'r12',mystery:{assignmentRef:wrongAssignment?'other':'assignment-x'}};};
 return {events,process:createMacroHandoffProcessor({store,executeOriginal,readAssembly})};
}
test('processes confirmed assignment under handoff lock and completes once',async()=>{
 const a=make(),result=await a.process({registrationId:'r12'});
 assert.equal(result.status,'completed');
 assert.deepEqual(a.events.map(x=>Array.isArray(x)?x[0]:x),['lock','assign','assembly','complete']);
 assert.equal(result.deliveryAuthorized,false);
});
test('does not redraw completed handoff',async()=>{
 const a=make({state:'completed'}),result=await a.process({registrationId:'r12'});
 assert.equal(result.alreadyCompleted,true);
 assert.deepEqual(a.events,['lock']);
});
test('waits for NFT assembly without completing',async()=>{
 const a=make({assembly:'waiting_for_nft'}),result=await a.process({registrationId:'r12'});
 assert.equal(result.status,'awaiting_assembly');
 assert.ok(!a.events.some(x=>Array.isArray(x)&&x[0]==='complete'));
});
test('fails closed on different assignment',async()=>{
 const a=make({wrongAssignment:true});
 await assert.rejects(a.process({registrationId:'r12'}),/HANDOFF_ASSEMBLY_ASSIGNMENT_MISMATCH/);
 assert.ok(!a.events.some(x=>Array.isArray(x)&&x[0]==='complete'));
});
test('requires trusted locking and executor ports',()=>{
 assert.throws(()=>createMacroHandoffProcessor({}),/MACRO_HANDOFF_PORTS_REQUIRED/);
});
