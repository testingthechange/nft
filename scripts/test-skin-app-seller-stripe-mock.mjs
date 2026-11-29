import assert from "node:assert/strict";
import {priceListing,makeDemoSellerAcceptance,respondToDemoBid,submitDemoBid,DEMO_MARKET_LISTINGS} from "../src/skinAppCommerceMock.js";
assert.equal(priceListing(299.99).tier,"seller_direct");
assert.equal(priceListing(300).tier,"buyer_service_fee");
assert.equal(priceListing(699.99).buyerCents,72499);
assert.equal(priceListing(700).tier,"sales_team_commission");
assert.equal(priceListing(700).buyerCents,85400);
const cases=[
 [225,"free_direct_contact",0,22500],
 [450,"stripe_standard_25_fee",2500,47500],
 [700,"stripe_staff_22_percent",15400,85400]
];
for(const [amount,route,fee,total] of cases){
 const bid=respondToDemoBid(submitDemoBid(DEMO_MARKET_LISTINGS[1],amount,1),"accepted");
 assert.throws(()=>makeDemoSellerAcceptance(bid,{contactMethod:"email",contactValue:"seller@example.com",confirmed:false}));
 const x=makeDemoSellerAcceptance(bid,{contactMethod:"email",contactValue:"seller@example.com",confirmed:true});
 assert.equal(x.route,route);assert.equal(x.feeCents,fee);assert.equal(x.amountCents,total);
 assert.equal(x.contactDelivery,"preview_not_sent");assert.equal(x.paymentStatus,"not_started");
 assert.equal(x.backendWrite,"not_performed");
}
const accepted=respondToDemoBid(submitDemoBid(DEMO_MARKET_LISTINGS[1],450,2),"accepted");
assert.equal(makeDemoSellerAcceptance(accepted,{contactMethod:"text",contactValue:"+1 555 111 2222",confirmed:true}).method,"text");
assert.throws(()=>makeDemoSellerAcceptance(accepted,{contactMethod:"text",contactValue:"123",confirmed:true}));
assert.throws(()=>makeDemoSellerAcceptance(accepted,{contactMethod:"email",contactValue:"invalid",confirmed:true}));
console.log("SKIN_APP_SELLER_STRIPE_ROUTE_MOCK_PASS");
