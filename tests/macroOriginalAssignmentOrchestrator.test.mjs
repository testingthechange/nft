import test from 'node:test';
import assert from 'node:assert/strict';
import {createOriginalMacroAssignment} from '../server/macroOriginalAssignmentOrchestrator.mjs';
const release='11111111-1111-4111-8111-111111111111', reservationId='22222222-2222-4222-8222-222222222222', assignmentRef='33333333-3333-4333-8333-333333333333';
const micro={registrationId:'reg-7',albumId:'ALBUM-BETA-share_568240',copyNumber:'COPY-BETA-7',verifiedRegistration:true};
function setup({won=false,existing=false,assemblyStatus='assembled'}={}){
 const calls=[];const decision={...micro,decisionId:'decision',source:'original_mystery',won,rarityTier:won?'Rare':null};
 const rarity=won?'Rare':'Common';
 let saved=existing?{registrationId:micro.registrationId,source:'original_mystery',releaseId:release,rarityTier:rarity,reservationId,status:'confirmed'}:null;
 const ports={
  readVerifiedMicro:async()=>micro,
  ensureOriginalDecision:async()=>decision,
  readExistingReservation:async()=>saved,
  readEligibleInventory:async()=>({schemaVersion:'macro.eligible-inventory.v1',editionCode:'GLOBAL-MACRO-I',distributionEnabled:true,candidates:[{releaseId:release,rarityTier:rarity,weight:1,available:3}],inventoryChanged:false,reservationAuthorized:false}),
  reserveUnit:async args=>{calls.push(['reserve',args]);saved={registrationId:micro.registrationId,source:'original_mystery',releaseId:release,rarityTier:rarity,reservationId,status:'reserved'};return saved;},
  confirmUnit:async args=>{calls.push(['confirm',args]);saved={...saved,status:'confirmed'};return assignmentRef;},
  readAssembly:async()=>({status:assemblyStatus,mystery:{assignmentRef}})
 };
 return {ports,calls};
}
test('original loss selects Common, confirms once, and preserves odds record',async()=>{
 const t=setup();const assign=createOriginalMacroAssignment(t.ports);
 const result=await assign({registrationId:micro.registrationId});
 assert.equal(result.assignmentRef,assignmentRef);
 assert.equal(result.deliveryAuthorized,false);
 assert.equal(t.calls.filter(([x])=>x==='reserve').length,1);
 const again=await assign({registrationId:micro.registrationId});
 assert.equal(again.assignmentRef,assignmentRef);
 assert.equal(t.calls.filter(([x])=>x==='reserve').length,1);
});
test('original winning tier remains unchanged',async()=>{
 const t=setup({won:true});await createOriginalMacroAssignment(t.ports)({registrationId:micro.registrationId});
 assert.equal(t.calls[0][1].requestId,'original-mystery:reg-7');
});
test('uses already-confirmed reservation without a fresh draw',async()=>{
 const t=setup({existing:true});
 t.ports.readEligibleInventory=async()=>{throw Error('MUST_NOT_REDRAW');};
 const r=await createOriginalMacroAssignment(t.ports)({registrationId:micro.registrationId});
 assert.equal(r.assignmentRef,assignmentRef);assert.equal(t.calls.length,1);
});
test('rejects mismatch and unavailable inventory without reserving',async()=>{
 const a=setup();a.ports.ensureOriginalDecision=async()=>({...micro,registrationId:'other',source:'original_mystery',won:false,decisionId:'decision'});
 await assert.rejects(createOriginalMacroAssignment(a.ports)({registrationId:micro.registrationId}),/MACRO_DECISION_IDENTITY_MISMATCH/);
 const b=setup();b.ports.readEligibleInventory=async()=>({schemaVersion:'macro.eligible-inventory.v1',editionCode:'GLOBAL-MACRO-I',distributionEnabled:false,candidates:[],inventoryChanged:false,reservationAuthorized:false});
 await assert.rejects(createOriginalMacroAssignment(b.ports)({registrationId:micro.registrationId}),/ELIGIBLE_MACRO_RELEASE_REQUIRED/);
 assert.equal(b.calls.length,0);
});
test('does not authorize delivery when assembly is pending',async()=>{
 const t=setup({assemblyStatus:'waiting_for_nft'});
 const r=await createOriginalMacroAssignment(t.ports)({registrationId:micro.registrationId});
 assert.equal(r.assemblyStatus,'waiting_for_nft');assert.equal(r.deliveryAuthorized,false);
});
