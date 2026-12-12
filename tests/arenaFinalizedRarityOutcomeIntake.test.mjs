import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareFinalizedArenaRarityOutcome} from '../server/arenaFinalizedRarityOutcomeIntake.mjs';

const identity={campaignId:42,dropExecutionId:'drop-a',seatNumber:7,registrationId:'registration-7',albumId:'ALBUM-7',copyNumber:'COPY-7'};
const arena={...identity,source:'nft.verified-arena-manufactured-seat',verified:true,finalized:true};
const micro={...identity,source:'nft.finalized-micro-producer',verified:true,finalized:true,persisted:true,assigned:true,won:false,evidenceRef:'micro-proof-7'};
const macro={...identity,source:'nft.finalized-macro-producer',verified:true,finalized:true,persisted:true,assigned:true,won:false,evidenceRef:'macro-proof-7'};
const make=(changes={})=>prepareFinalizedArenaRarityOutcome({arena,micro,macro,...changes});

test('verified Micro and Macro loser evidence produces read-only outcome intake',()=>{
 const result=make();
 assert.equal(result.microWon,false);
 assert.equal(result.macroWon,false);
 assert.equal(result.status,'validated_not_persisted');
 assert.equal(result.persisted,false);
 assert.equal(result.inventoryChanged,false);
});
test('micro win and macro loss retain separate true outcomes',()=>{
 const result=make({micro:{...micro,won:true}});
 assert.equal(result.microWon,true);
 assert.equal(result.macroWon,false);
});
test('rejects Micro design preview and unpersisted assignment',()=>{
 assert.throws(()=>make({micro:{...micro,finalized:false,persisted:false,assigned:false}}),/FINALIZED_MICRO_EVIDENCE_REQUIRED/);
 assert.throws(()=>make({micro:{...micro,source:'nft.micro-preview'}}),/FINALIZED_MICRO_EVIDENCE_REQUIRED/);
});
test('rejects Macro missing proof and mismatched registration',()=>{
 assert.throws(()=>make({macro:{...macro,evidenceRef:''}}),/FINALIZED_MACRO_EVIDENCE_REQUIRED/);
 assert.throws(()=>make({macro:{...macro,registrationId:'another-registration'}}),/FINALIZED_MACRO_EVIDENCE_REQUIRED/);
});
test('rejects cross-seat and duplicate evidence references',()=>{
 assert.throws(()=>make({macro:{...macro,seatNumber:8}}),/FINALIZED_MACRO_EVIDENCE_REQUIRED/);
 assert.throws(()=>make({macro:{...macro,evidenceRef:micro.evidenceRef}}),/MICRO_MACRO_EVIDENCE_NOT_DISTINCT/);
});
test('rejects unverified manufactured seat',()=>{
 assert.throws(()=>make({arena:{...arena,verified:false}}),/VERIFIED_ARENA_SEAT_REQUIRED/);
});
