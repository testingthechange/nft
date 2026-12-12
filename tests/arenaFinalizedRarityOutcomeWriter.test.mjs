import test from 'node:test';
import assert from 'node:assert/strict';
import {persistFinalizedArenaRarityOutcome} from '../server/arenaFinalizedRarityOutcomeWriter.mjs';

const execution='11111111-1111-4111-8111-111111111111';
const identity={campaignId:42,dropExecutionId:execution,seatNumber:7,registrationId:'registration-7',albumId:'ALBUM-7',copyNumber:'COPY-7'};
const evidence={
 arena:{...identity,source:'nft.verified-arena-manufactured-seat',verified:true,finalized:true},
 micro:{...identity,source:'nft.finalized-micro-producer',verified:true,finalized:true,persisted:true,assigned:true,won:false,evidenceRef:'micro-proof-7'},
 macro:{...identity,source:'nft.finalized-macro-producer',verified:true,finalized:true,persisted:true,assigned:true,won:false,evidenceRef:'macro-proof-7'}
};
function mockDb({existing=null,campaignStatus='manufactured',seatExists=true}={}){
 let row=existing,commits=0,rollbacks=0,ends=0;
 const client={
  async connect(){},async end(){ends++;},
  async query(sql,values){
   if(sql==='BEGIN'||sql==='COMMIT'||sql==='ROLLBACK'){
    if(sql==='COMMIT')commits++;
    if(sql==='ROLLBACK')rollbacks++;
    return {rows:[]};
   }
   if(sql.includes('current_database()'))return {rows:[{name:'ajine_nft_postgres'}]};
   if(sql.includes('FROM public."AJINE_Campaigns"'))return {rows:[{drop_execution_id:execution,drop_execution_status:campaignStatus,drop_verified_paid_quantity:8}]};
   if(sql.includes('FROM ajine_private.arena_manufactured_cards'))return {rows:seatExists?[{purchase_slot:7}]:[]};
   if(sql.includes('INSERT INTO ajine_private.arena_finalized_rarity_outcomes')){
    if(row)return {rows:[]};
    row={id:'row-7',registration_id:values[3],album_id:values[4],copy_number:values[5],
      micro_won:values[6],macro_won:values[7],micro_evidence_ref:values[8],macro_evidence_ref:values[9]};
    return {rows:[{id:row.id}]};
   }
   if(sql.includes('FROM ajine_private.arena_finalized_rarity_outcomes'))return {rows:row?[row]:[]};
   throw Error('UNEXPECTED_SQL');
  }
 };
 return {client,stats:()=>({commits,rollbacks,ends})};
}
const opts=m=>({connectionString:'mock',clientFactory:()=>m.client});

test('inserts finalized outcome and commits with no inventory changes',async()=>{
 const m=mockDb();
 const result=await persistFinalizedArenaRarityOutcome(evidence,opts(m));
 assert.equal(result.written,true);
 assert.equal(result.alreadyRecorded,false);
 assert.equal(result.microWon,false);
 assert.equal(result.inventoryChanged,false);
 assert.equal(m.stats().commits,1);
});
test('identical retry is idempotent',async()=>{
 const m=mockDb();
 await persistFinalizedArenaRarityOutcome(evidence,opts(m));
 const again=await persistFinalizedArenaRarityOutcome(evidence,opts(m));
 assert.equal(again.written,false);
 assert.equal(again.alreadyRecorded,true);
 assert.equal(m.stats().commits,2);
});
test('conflicting result fails closed and rolls back',async()=>{
 const m=mockDb();
 await persistFinalizedArenaRarityOutcome(evidence,opts(m));
 await assert.rejects(()=>persistFinalizedArenaRarityOutcome({...evidence,micro:{...evidence.micro,won:true}},opts(m)),/ARENA_OUTCOME_IMMUTABLE_CONFLICT/);
 assert.equal(m.stats().rollbacks,1);
});
test('unverified campaign and missing seat never write',async()=>{
 for(const cfg of [{campaignStatus:'pending'},{seatExists:false}]){
  const m=mockDb(cfg);
  await assert.rejects(()=>persistFinalizedArenaRarityOutcome(evidence,opts(m)),/ARENA_EXECUTION_NOT_VERIFIED_FINAL|ARENA_MANUFACTURED_SEAT_NOT_FOUND/);
  assert.equal(m.stats().commits,0);
  assert.equal(m.stats().rollbacks,1);
 }
});
test('preview and non-UUID execution are rejected',async()=>{
 const m=mockDb();
 await assert.rejects(()=>persistFinalizedArenaRarityOutcome({...evidence,micro:{...evidence.micro,finalized:false}},opts(m)),/FINALIZED_MICRO_EVIDENCE_REQUIRED/);
 const wrong='not-a-uuid';
 const bad=Object.fromEntries(Object.entries(evidence).map(([k,v])=>[k,{...v,dropExecutionId:wrong}]));
 await assert.rejects(()=>persistFinalizedArenaRarityOutcome(bad,opts(m)),/ARENA_EXECUTION_UUID_REQUIRED/);
 assert.equal(m.stats().commits,0);
});
