import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyOriginalArenaMicroEvidence as micro,classifyOriginalArenaMacroEvidence as macro} from '../server/arenaOriginalRarityClassification.mjs';
const mi={schemaVersion:'arena.original-micro.verified-identity.v1',verifiedRegistration:true,won:null,microResultFinalized:false,eligibleForFinalOutcome:false,registrationId:'r1',albumId:'a1',copyNumber:'COPY-BETA-777'};
const ma={schemaVersion:'arena.original-macro.confirmed-evidence.v1',assignmentConfirmed:true,won:null,winnerPolicyVerified:false,eligibleForFinalOutcome:false,registrationId:'r1',albumId:'a1',copyNumber:'COPY-BETA-777',allocationId:'allocation1',rarityTier:'Rare'};
const mp={status:'approved',kind:'micro',version:'v1',firstIssueEnd:10,milestones:[100,500],roundNumbers:[1000],minRepeatLength:3,minSequenceLength:3,minPalindromeLength:3,luckyNumbers:[7,777,7777],winningGroups:['first_issue','milestone','round_number','repeating','sequential','palindrome','lucky_clover']};
const ap={status:'approved',kind:'macro',version:'v1',allTiers:['Common','Rare','Grail'],winningTiers:['Rare','Grail']};
test('Micro classifies copy #777 but does not finalize prize',()=>{
 const r=micro(mi,mp);
 assert.equal(r.won,true);assert.ok(r.qualifyingGroups.includes('lucky_clover'));
 assert.equal(r.producerFinalized,false);assert.equal(r.eligibleForFinalOutcome,false);
});
test('Micro distinguishes standard copy from award candidate',()=>{
 const r=micro({...mi,copyNumber:'COPY-BETA-42'},mp);
 assert.equal(r.won,false);assert.deepEqual(r.qualifyingGroups,[]);
});
test('Macro tier winner candidate cannot issue or persist awards',()=>{
 const r=macro(ma,ap);assert.equal(r.won,true);
 assert.equal(r.persisted,false);assert.equal(r.producerFinalized,false);
 assert.equal(r.inventoryChanged,false);
});
test('Macro Common is not a prize under supplied tier policy',()=>{
 assert.equal(macro({...ma,rarityTier:'Common'},ap).won,false);
});
test('unapproved policies and unknown tiers are blocked',()=>{
 assert.throws(()=>micro(mi,{...mp,status:'draft'}),/MICRO_APPROVED_WINNER_POLICY_REQUIRED/);
 assert.throws(()=>macro(ma,{...ap,status:'draft'}),/MACRO_APPROVED_WINNER_POLICY_REQUIRED/);
 assert.throws(()=>macro({...ma,rarityTier:'Ultimate'},ap),/MACRO_WINNING_TIERS_INVALID/);
});
test('invalid input cannot be disguised as producer-final result',()=>{
 assert.throws(()=>micro({...mi,verifiedRegistration:false},mp),/VERIFIED_MICRO_IDENTITY_REQUIRED/);
 assert.throws(()=>macro({...ma,won:true},ap),/CONFIRMED_MACRO_EVIDENCE_REQUIRED/);
});
