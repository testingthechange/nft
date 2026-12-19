import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaStandardCheckoutRoute,ARENA_STANDARD_CHECKOUT_PATH,verifyArenaStandardStripe} from '../server/arenaStandardCheckoutRoute.mjs';
const secret='a'.repeat(32);
const env={AJINE_ARENA_STANDARD_CHECKOUT_TOKEN:secret,AJINE_ARENA_STANDARD_PERPETUAL_ENABLED:'true',STRIPE_TEST_SECRET_KEY:'sk_test_fake',AJINE_COMMERCIAL_READONLY_DATABASE_URL:'unused',AJINE_DIRECTUS_PREPRINT_READ_ENABLED:'true'};
const identity={editionId:2,albumId:'ALBUM-BETA-share_930655',manifestId:'test',ownerRef:'user_test',holdId:'bbbbbbbb-bbbb-bbbb-bbbb-000000000001',priceCents:2500};
const sessionId='cs_test_example';
const stripe={id:sessionId,livemode:false,mode:'payment',currency:'usd',amount_total:2500,status:'complete',payment_status:'paid',payment_intent:'pi_example',metadata:{share_id:'share_930655',clerk_user_id:'user_test',ajine_micro_hold:identity.holdId,ajine_arena_standard:'true',quantity:'1'}};
async function call(body,opts={}){
 let response;const calls=[];const req={method:'POST',headers:{authorization:'Bearer '+secret}};
 const handled=await arenaStandardCheckoutRoute({...req,...opts.req},null,ARENA_STANDARD_CHECKOUT_PATH,(_,code,payload)=>{response={code,payload}},async()=>body,{
 env:opts.env??env,open:async()=>({end:async()=>{}}),retrieve:async()=>opts.session??stripe,
 prove:opts.prove??(async()=>{throw Error('unverified registration')}),
 run:async(_,data)=>{calls.push(data);return {sessionId,copyNumber:52,status:'held'};},...opts.deps});
 assert.equal(handled,true);return {response,calls};
}
test('off and unauthenticated requests never reach the database',async()=>{
 for(const [opts,status] of [[{env:{...env,AJINE_ARENA_STANDARD_PERPETUAL_ENABLED:'false'}},503],[{req:{headers:{}}},401]]){
  const {response,calls}=await call({action:'reserve',identity},opts);assert.equal(response.code,status);assert.equal(calls.length,0);
 }
});
test('verified Stripe metadata is exact, sandbox-only, and linked to hold',()=>{
 assert.equal(verifyArenaStandardStripe(stripe,identity,sessionId).verified,true);
 for(const s of [{...stripe,livemode:true},{...stripe,amount_total:1},{...stripe,metadata:{...stripe.metadata,ajine_micro_hold:'other'}},{...stripe,metadata:{...stripe.metadata,ajine_arena_standard:'false'}}])assert.throws(()=>verifyArenaStandardStripe(s,identity,sessionId));
});
test('paid issue cannot use client supplied evidence or unverified ownership',async()=>{
 const r=await call({action:'issue',identity,sessionId,registrationId:'1',evidence:{verified:true,registrationVerified:true}});
 assert.equal(r.response.code,409);assert.deepEqual(r.calls.map(c=>c.action),['read']);
});
test('bind reads Stripe independently and passes exact session',async()=>{
 const r=await call({action:'bind',identity,sessionId});
 assert.equal(r.response.code,200);assert.deepEqual(r.calls.map(c=>c.action),['read','bind']);
 assert.equal(r.calls[1].evidence.holdId,identity.holdId);
});
test('malformed hold metadata blocks bind',async()=>{
 const r=await call({action:'bind',identity,sessionId},{session:{...stripe,metadata:{}}});
 assert.equal(r.response.code,409);assert.deepEqual(r.calls.map(c=>c.action),['read']);
});
