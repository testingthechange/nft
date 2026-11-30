import assert from "node:assert/strict";
import {priceListing,createDemoListing,confirmDemoListing} from "../src/skinAppCommerceMock.js";
const cases=[
 [299.99,"seller_direct",0,29999],
 [300,"buyer_service_fee",2500,32500],
 [699.99,"buyer_service_fee",2500,72499],
 [700,"sales_team_commission",15400,85400],
 [700.01,"sales_team_commission",15400,85401],
 [1000,"sales_team_commission",22000,122000]
];
for(const [ask,tier,fee,total] of cases){
 const item=priceListing(ask);
 assert.equal(item.tier,tier);assert.equal(item.feeCents,fee);assert.equal(item.buyerCents,total);
}
for(const bad of ["",0,-1,"abc",1.001])assert.throws(()=>priceListing(bad));
assert.throws(()=>createDemoListing({askingPrice:450,date:"2026-12-01",time:"12:30",confirmed:false,sequence:1}));
const direct=createDemoListing({askingPrice:250,date:"2026-12-01",time:"12:30",confirmed:true,sequence:1});
assert.equal(direct.status,"pending_seller_email_confirmation");
assert.equal(confirmDemoListing(direct).status,"seller_transfer_arrangements");
const middle=createDemoListing({askingPrice:500,date:"2026-12-01",time:"12:30",confirmed:true,sequence:2});
assert.equal(confirmDemoListing(middle).status,"mock_listed_for_buyer_search");
const high=createDemoListing({askingPrice:1000,date:"2026-12-01",time:"12:30",confirmed:true,sequence:3});
assert.equal(confirmDemoListing(high).status,"pending_sales_review");
assert.equal(high.backendWrite,"not_performed");
console.log("SKIN_APP_COMMERCE_MOCK_PASS");
