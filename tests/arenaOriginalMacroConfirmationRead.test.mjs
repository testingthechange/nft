import test from 'node:test';
import assert from 'node:assert/strict';
import {readConfirmedOriginalArenaMacroEvidence} from '../server/arenaOriginalMacroConfirmationRead.mjs';
const identity={registrationId:'REG-1',albumId:'ALBUM-1',copyNumber:'COPY-1'};
const confirmed={allocationId:'alloc-1',registrationId:'REG-1',albumId:'ALBUM-1',copyNumber:'COPY-1',releaseId:'release-1',rarityTier:'Common',channel:'normal',mintEvidenceRef:'verified-mint-1',confirmedAt:new Date(),supplyRarityTier:'Common'};
function mock(rows=[confirmed],database='ajine_nft_postgres') {
 return {async connect(){},async end(){},async query(sql){
  if(sql.includes('current_database()'))return {rows:[{name:database}]};
  if(sql.includes('FROM ajine_private.mystery_distribution_ledger'))return {rows};
  return {rows:[]};
 }};
}
const options=(rows,database)=>({connectionString:'test',clientFactory:()=>mock(rows,database)});
test('confirmed original Macro evidence is readable but never infers winning',async()=>{
 const result=await readConfirmedOriginalArenaMacroEvidence(identity,options([confirmed]));
 assert.equal(result.assignmentConfirmed,true);
 assert.equal(result.rarityTier,'Common');
 assert.equal(result.won,null);
 assert.equal(result.winnerPolicyVerified,false);
 assert.equal(result.eligibleForFinalOutcome,false);
 assert.equal(result.inventoryChanged,false);
});
test('missing or duplicate original distributions are blocked',async()=>{
 await assert.rejects(()=>readConfirmedOriginalArenaMacroEvidence(identity,options([])),/ORIGINAL_MACRO_CONFIRMED_ASSIGNMENT_REQUIRED/);
 await assert.rejects(()=>readConfirmedOriginalArenaMacroEvidence(identity,options([confirmed,confirmed])),/ORIGINAL_MACRO_CONFIRMED_ASSIGNMENT_REQUIRED/);
});
test('mismatched identity, rarity, or mint evidence are blocked',async()=>{
 for(const row of [
  {...confirmed,copyNumber:'COPY-2'},
  {...confirmed,supplyRarityTier:'Rare'},
  {...confirmed,mintEvidenceRef:null}
 ])await assert.rejects(()=>readConfirmedOriginalArenaMacroEvidence(identity,options([row])),/ORIGINAL_MACRO_CONFIRMATION_INCONSISTENT/);
});
test('wrong database and missing identity fail closed',async()=>{
 await assert.rejects(()=>readConfirmedOriginalArenaMacroEvidence(identity,options([confirmed],'other_db')),/NFT_DATABASE_MISMATCH/);
 await assert.rejects(()=>readConfirmedOriginalArenaMacroEvidence({...identity,copyNumber:''},options([confirmed])),/MACRO_REGISTRATION_IDENTITY_REQUIRED/);
});
