import test from "node:test";
import assert from "node:assert/strict";
import {advanceCampaign} from "./campaignPoolPolicy.mjs";
const c={advertised_maximum:5000,campaign_ceiling:5000,current_pool_size:500,initial_pool_size:500,expansion_increment:500,expansion_enabled:true,edition_locked:false};
test("holds do not expand",()=>assert.equal(advanceCampaign(c,{paid:499,reserved:1,highestCommittedSlot:500,expand:true}).current_pool_size,500));
test("paid sellout expands",()=>assert.equal(advanceCampaign(c,{paid:500,reserved:0,highestCommittedSlot:500,expand:true}).current_pool_size,1000));
test("opened pool cannot shrink",()=>assert.throws(()=>advanceCampaign({...c,current_pool_size:1000},{paid:500,reserved:0,highestCommittedSlot:500,requestedCeiling:500})));
test("paid ceiling locks edition",()=>assert.equal(advanceCampaign({...c,current_pool_size:5000},{paid:5000,reserved:0,highestCommittedSlot:5000,expand:true}).final_edition_size,5000));
test("expansion respects reduced ceiling",()=>assert.equal(advanceCampaign(c,{paid:500,reserved:0,highestCommittedSlot:500,requestedCeiling:750,expand:true}).current_pool_size,750));
