import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareSecondChanceMacroRequestForArena} from '../server/arenaSecondChanceMacroRequestConnection.mjs';

const secret='a-long-testing-secret-for-second-chance-123';
const config={enabled:true,distribution_percentage:'50',inventory_source:'global_macro_universe',maximum_extra_cards_per_album:1,total_distributed:0};
const rows=Array.from({length:4},(_,i)=>({seatNumber:i+1,registrationId:'R'+(i+1),albumId:'ALBUM',copyNumber:'COPY'+(i+1),microWon:i===0,macroWon:false,microEvidence:'micro-'+i,macroEvidence:'macro-'+i,verifiedAt:new Date(),outcomeId:'O'+i}));
const factory=()=>({
  async connect(){},async end(){},
  async query(sql){
    if(sql.includes('current_database()'))return {rows:[{name:'ajine_nft_postgres'}]};
    if(sql.includes('FROM public."AJINE_Campaigns"'))return {rows:[{id:4,drop_execution_id:'drop-id',drop_execution_status:'manufactured',drop_verified_paid_quantity:4}]};
    if(sql.includes('LEFT JOIN ajine_private.arena_finalized_rarity_outcomes'))return {rows};
    return {rows:[]};
  }
});
const options={connectionString:'test',secret,clientFactory:factory,directusOptions:{token:'test',fetchImpl:async()=>({ok:true,json:async()=>({data:config})})}};
test('verified Arena -> losers -> pending Macro request includes selected registration IDs',async()=>{
 const outcome=await prepareSecondChanceMacroRequestForArena(4,options);
 assert.equal(outcome.proposal.eligibleLosers,3);
 assert.equal(outcome.proposal.secondChanceSelected,1);
 const request=JSON.parse(outcome.requestJson);
 assert.equal(request.count,1);
 assert.equal(request.recipients.length,1);
 assert.equal(outcome.acknowledgement.accepted,false);
 assert.equal(outcome.acknowledgement.allocated,0);
 assert.equal(outcome.executed,false);
 assert.equal(outcome.inventoryChanged,false);
});
test('no final Micro/Macro outcome means no request',async()=>{
 const incomplete=rows.map((r,i)=>i===2?{...r,macroEvidence:null}:r);
 const bad={...options,clientFactory:()=>({...factory(),async query(sql){
  if(sql.includes('current_database()'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(sql.includes('FROM public."AJINE_Campaigns"'))return {rows:[{id:4,drop_execution_id:'drop-id',drop_execution_status:'manufactured',drop_verified_paid_quantity:4}]};
  if(sql.includes('LEFT JOIN ajine_private.arena_finalized_rarity_outcomes'))return {rows:incomplete};
  return {rows:[]};
 }})};
 await assert.rejects(()=>prepareSecondChanceMacroRequestForArena(4,bad),/OUTCOMES_INCOMPLETE/);
});
