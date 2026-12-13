import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacroOriginalPipeline} from '../server/macroOriginalPipeline.mjs';

const registrationId='reg1';
const releaseId='11111111-1111-4111-8111-111111111111';
const reservationId='22222222-2222-4222-8222-222222222222';
const assignmentRef='33333333-3333-4333-8333-333333333333';
function fixture(){
 const calls=[];
 const micro={registrationId,albumId:'album',copyNumber:'copy1',verifiedRegistration:true};
 const assembly={status:'assembled',registrationId,mystery:{assignmentRef}};
 return {calls,parts:{
  readPorts:{
   readVerifiedMicro:async()=>{calls.push('readMicro');return micro;},
   readEligibleInventory:async()=>{calls.push('inventory');return {schemaVersion:'macro.eligible-inventory.v1',editionCode:'GLOBAL-MACRO-I',distributionEnabled:true,candidates:[{releaseId,rarityTier:'Common',weight:1,available:2}],inventoryChanged:false,reservationAuthorized:false};}
  },
  readCombinedOutcome:async()=>({registrationId,albumId:'album',copyNumber:'copy1',combinedWon:false,evidenceVerified:true,combinedOddsCertified:true,combinedOddsBasisPoints:780,assignmentAuthorized:true,rarityFinalized:true}),
  awardStore:{transaction:async fn=>fn({
   lockRegistration:async()=>{},readVerifiedRegistration:async()=>micro,
   readDecision:async()=>({decisionId:'decision1',registrationId,albumId:'album',copyNumber:'copy1',source:'original_mystery',won:false,rarityTier:null,combinedOutcomeFinalized:true,combinedOddsBasisPoints:780,allocationSource:'album_mystery_combined'}),distributionEnabled:async()=>true,
   readApprovedPolicy:async()=>({source:'original_mystery',version:'v1',enabled:true,winBasisPoints:0,rarityWeights:[{rarity:'Common',weight:1}]}),
   insertDecision:async r=>{calls.push('decision');return {decisionId:'decision1',...r};}
  })},
  reservationPorts:{
   readExistingReservation:async()=>{calls.push('checkReservation');return null;},
   reserveUnit:async({releaseId:id})=>{calls.push('reserve');assert.equal(id,releaseId);return {reservationId,releaseId,registrationId,source:'original_mystery',rarityTier:'Common',status:'reserved'};},
   confirmUnit:async()=>{calls.push('confirm');return assignmentRef;}
  },
  handoffStore:{
   withLockedHandoff:async(id,fn)=>{calls.push('lock');return fn({registrationId:id,albumId:'album',copyNumber:'copy1',purchaseMode:'standard',state:'pending'});},
   markCompleted:async()=>{calls.push('complete');}
  },
  readAssembly:async()=>assembly,
  readQueued:async()=>[registrationId],
  workerOptions:{enabled:true,executeEnabled:true}
 }};
}
test('pipeline composes award, eligibility, reserve, confirmation, assembly and handoff',async()=>{
 const f=fixture();
 const pipeline=createMacroOriginalPipeline(f.parts);
 const result=await pipeline.worker.tick();
 assert.deepEqual(result,{status:'processed',processed:1,errors:0});
 assert.deepEqual(f.calls,['lock','readMicro','checkReservation','inventory','reserve','confirm','complete']);
});
test('pipeline fails closed on missing trusted dependency',()=>{
 const f=fixture();delete f.parts.reservationPorts.confirmUnit;
 assert.throws(()=>createMacroOriginalPipeline(f.parts),/MACRO_PIPELINE_PORT_REQUIRED:confirmUnit/);
});
test('worker stays disabled unless explicitly enabled',async()=>{
 const f=fixture();f.parts.workerOptions={enabled:false,executeEnabled:false};
 assert.deepEqual(await createMacroOriginalPipeline(f.parts).worker.tick(),{status:'disabled',processed:0});
 assert.deepEqual(f.calls,[]);
});

test('no finalized shared outcome means no inventory reservation or confirmation',async()=>{
 const f=fixture();
 f.parts.awardStore.transaction=async fn=>fn({readDecision:async()=>null});
 const result=await createMacroOriginalPipeline(f.parts).worker.tick();
 assert.deepEqual(result,{status:'processed',processed:0,errors:1});
 assert.ok(!f.calls.includes('reserve'));
 assert.ok(!f.calls.includes('confirm'));
});
test('uncoordinated legacy Macro decision is never accepted',async()=>{
 const f=fixture();
 f.parts.awardStore.transaction=async fn=>fn({readDecision:async()=>({
  decisionId:'decision1',registrationId,albumId:'album',copyNumber:'copy1',
  source:'original_mystery',won:true,rarityTier:'Rare'
 })});
 const result=await createMacroOriginalPipeline(f.parts).worker.tick();
 assert.equal(result.errors,1);
 assert.ok(!f.calls.includes('reserve'));
});

test('uncertified Arena combined source refuses original mystery inventory',async()=>{
 const f=fixture();
 f.parts.readCombinedOutcome=async()=>({registrationId,albumId:'album',copyNumber:'copy1',combinedWon:false,
  evidenceVerified:true,combinedOddsCertified:false,combinedOddsBasisPoints:null,assignmentAuthorized:false,rarityFinalized:false});
 const result=await createMacroOriginalPipeline(f.parts).worker.tick();
 assert.equal(result.errors,1);
 assert.equal(f.calls.includes('reserve'),false);
 assert.equal(f.calls.includes('confirm'),false);
});
test('album result and Macro decision must describe same winning outcome',async()=>{
 const f=fixture();
 f.parts.readCombinedOutcome=async()=>({registrationId,albumId:'album',copyNumber:'copy1',combinedWon:true,
  evidenceVerified:true,combinedOddsCertified:true,combinedOddsBasisPoints:780,assignmentAuthorized:true,rarityFinalized:true});
 const result=await createMacroOriginalPipeline(f.parts).worker.tick();
 assert.equal(result.errors,1);
 assert.equal(f.calls.includes('reserve'),false);
});
