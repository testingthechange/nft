import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareArenaSecondChanceDrop} from '../server/arenaSecondChanceDropConnection.mjs';

const secret='testing-only-long-secret-not-production-123';
const seats=Array.from({length:1000},(_,i)=>({
 seatNumber:i+1,registrationId:'R'+(i+1),albumId:'ALBUM',
 copyNumber:'COPY-'+(i+1),resultsFinalized:true,
 microWon:i<100,macroWon:false
}));
const drop={source:'nft.verified-arena-drop-results',verified:true,finalized:true,
 campaignId:42,dropExecutionId:'DROP-42',finalizedSeatCount:1000,seats};
const config=enabled=>({enabled,distribution_percentage:'2.00',
 inventory_source:'global_macro_universe',maximum_extra_cards_per_album:1,total_distributed:0});
const options=enabled=>({token:'test',fetchImpl:async()=>({ok:true,json:async()=>({data:config(enabled)})})});

test('disabled Directus yields zero proposed Second Chance IDs',async()=>{
 const p=await prepareArenaSecondChanceDrop({drop,secret,directusOptions:options(false)});
 assert.equal(p.configuredPercentage,2);
 assert.equal(p.appliedPercentage,0);
 assert.equal(p.eligibleLosers,900);
 assert.equal(p.secondChanceSelected,0);
 assert.equal(p.issued,false);
 assert.equal(p.inventoryChanged,false);
});
test('enabled config proposes exactly two percent of double losers, never issues',async()=>{
 const p=await prepareArenaSecondChanceDrop({drop,secret,directusOptions:options(true)});
 assert.equal(p.appliedPercentage,2);
 assert.equal(p.eligibleLosers,900);
 assert.equal(p.secondChanceSelected,18);
 assert.equal(p.losersWithoutSecondChance,882);
 assert.equal(p.issued,false);
 assert.equal(p.assigned,false);
 assert.equal(p.inventoryChanged,false);
 assert.equal(new Set(p.selections.map(x=>x.proposedSecondChanceId)).size,18);
});
test('unverified, incomplete, and inconsistent drops are rejected',async()=>{
 for(const invalid of [
  {...drop,verified:false},
  {...drop,finalized:false},
  {...drop,source:'sandbox'},
  {...drop,finalizedSeatCount:999},
  {...drop,seats:[{...seats[0],resultsFinalized:false},...seats.slice(1)]}
 ]) await assert.rejects(()=>prepareArenaSecondChanceDrop({drop:invalid,secret,directusOptions:options(false)}));
});
