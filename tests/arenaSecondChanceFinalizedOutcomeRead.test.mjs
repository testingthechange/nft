import test from 'node:test';
import assert from 'node:assert/strict';
import {readFinalizedArenaSecondChanceProposal} from '../server/arenaSecondChanceFinalizedOutcomeRead.mjs';

const config={enabled:false,distribution_percentage:'0.00',inventory_source:'global_macro_universe',maximum_extra_cards_per_album:1,total_distributed:0};
const options={token:'test',fetchImpl:async()=>({ok:true,json:async()=>({data:config})})};
const base={connectionString:'test',secret:'safe-test-secret-not-for-real-usage-123456',directusOptions:options};

function factory({missing=false,wrongDatabase=false}={}){
 const commands=[];
 const rows=Array.from({length:3},(_,i)=>({seatNumber:i+1,registrationId:missing&&i===2?null:'R'+(i+1),albumId:'ALBUM',copyNumber:'COPY'+(i+1),microWon:false,macroWon:false,microEvidence:missing&&i===2?null:'MICRO'+i,macroEvidence:'MACRO'+i,verifiedAt:new Date(),outcomeId:missing&&i===2?null:'ID'+i}));
 const client={async connect(){},async end(){},async query(sql){commands.push(sql);
 if(sql.includes('current_database()'))return {rows:[{name:wrongDatabase?'wrong':'ajine_nft_postgres'}]};
 if(sql.includes('FROM public."AJINE_Campaigns"'))return {rows:[{id:4,drop_execution_id:'drop-test',drop_execution_status:'manufactured',drop_verified_paid_quantity:3}]};
 if(sql.includes('LEFT JOIN ajine_private.arena_finalized_rarity_outcomes'))return {rows};
 return {rows:[]};
 }};
 return {clientFactory:()=>client,commands};
}
test('reads all finalized per-seat outcomes but disabled config selects nobody',async()=>{
 const f=factory();
 const r=await readFinalizedArenaSecondChanceProposal(4,{...base,clientFactory:f.clientFactory});
 assert.equal(r.eligibleLosers,3);
 assert.equal(r.secondChanceSelected,0);
 assert.equal(r.issued,false);
 assert.equal(r.inventoryChanged,false);
 assert.ok(f.commands.includes('BEGIN READ ONLY'));
 assert.ok(f.commands.includes('ROLLBACK'));
});
test('blocks incomplete results, wrong database, and bad IDs',async()=>{
 const f=factory({missing:true});
 await assert.rejects(()=>readFinalizedArenaSecondChanceProposal(4,{...base,clientFactory:f.clientFactory}),/OUTCOMES_INCOMPLETE/);
 const wrong=factory({wrongDatabase:true});
 await assert.rejects(()=>readFinalizedArenaSecondChanceProposal(4,{...base,clientFactory:wrong.clientFactory}),/NFT_DATABASE_MISMATCH/);
 await assert.rejects(()=>readFinalizedArenaSecondChanceProposal(0,base),/CAMPAIGN_ID_INVALID/);
});
