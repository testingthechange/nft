import test from 'node:test';
import assert from 'node:assert/strict';
import {createArenaCombinedOutcomeReader} from '../server/arenaCombinedOutcomeRead.mjs';

const sample={evidenceId:'33333333-3333-4333-8333-333333333333',registrationId:'registration-1',
 albumId:'album-1',copyNumber:'copy-1',dropExecutionId:'22222222-2222-4222-8222-222222222222',
 campaignId:1,purchaseSlot:1,microWon:true,macroWon:false,microEvidenceRef:'micro-ref',
 macroEvidenceRef:'macro-ref',verifiedAt:new Date(),registrationStatus:'verified'};
function mock(rows){
 const sql=[];
 return {sql,clientFactory:()=>({async connect(){},async end(){},async query(query){
  sql.push(query);
  if(query.includes('current_database()'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(query.includes('FROM ajine_private.arena_finalized_rarity_outcomes'))return {rows};
  return {rows:[]};
 }})};
}
test('joins finalized album and original mystery without creating another award',async()=>{
 const f=mock([sample]);
 const result=await createArenaCombinedOutcomeReader({connectionString:'database',clientFactory:f.clientFactory})({registrationId:'registration-1'});
 assert.equal(result.combinedWon,true);
 assert.equal(result.microWon,true);
 assert.equal(result.macroWon,false);
 assert.equal(result.assignmentAuthorized,false);
 assert.equal(result.combinedOddsCertified,false);
 assert.equal(result.combinedOddsBasisPoints,null);
 assert.ok(f.sql.some(q=>q.includes('READ ONLY')));
 assert.ok(f.sql.every(q=>!/^\s*(INSERT|UPDATE|DELETE|CREATE|ALTER|GRANT)/i.test(q)));
});
test('rejects nonexistent or ambiguous final album evidence',async()=>{
 for(const rows of [[],[sample,sample]]){
  const f=mock(rows);
  await assert.rejects(createArenaCombinedOutcomeReader({connectionString:'db',clientFactory:f.clientFactory})({registrationId:'registration-1'}),/FINALIZED_ALBUM_RESULT_REQUIRED/);
 }
});
test('rejects doubled original winner evidence',async()=>{
 const f=mock([{...sample,macroWon:true}]);
 await assert.rejects(createArenaCombinedOutcomeReader({connectionString:'db',clientFactory:f.clientFactory})({registrationId:'registration-1'}),/DOUBLE_ORIGINAL_AWARD_CONFLICT/);
});
test('requires verified album registration',async()=>{
 const f=mock([{...sample,registrationStatus:'pending'}]);
 await assert.rejects(createArenaCombinedOutcomeReader({connectionString:'db',clientFactory:f.clientFactory})({registrationId:'registration-1'}),/FINALIZED_ALBUM_RESULT_REQUIRED/);
});
