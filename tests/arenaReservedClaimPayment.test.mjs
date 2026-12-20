import test from 'node:test';
import assert from 'node:assert/strict';
import {buildReservedArenaCheckout,verifyReservedArenaStripe,requestReservedArenaStripe} from '../server/arenaReservedClaimPayment.mjs';
import {prepareReservedClaimCheckout,createReservedClaimCheckout} from '../server/arenaReservedClaimAuthority.mjs';
const i={reservationId:'53a2bd80-ed63-4228-8c3d-46381943e937',roomId:'d8f4980f-b35d-45b3-8e0f-20a17ad03001',ownerRef:'user_test',albumId:'ALBUM-BETA-share_930655',copyNumber:55,priceCents:3500,expiresAt:200000};
const charge={object:'charge',payment_intent:'pi_Test',paid:true,captured:true,status:'succeeded',amount:3500,currency:'usd',refunded:false,amount_refunded:0,disputed:false,created:199999};
const s={id:'cs_test_Test',mode:'payment',livemode:false,currency:'usd',amount_total:3500,amount_subtotal:3500,expires_at:i.expiresAt,metadata:{ajine_reserved_arena:'true',reservation_id:i.reservationId,room_id:i.roomId,owner_ref:i.ownerRef,album_id:i.albumId,copy_number:'55'},status:'complete',payment_status:'paid',payment_intent:{id:'pi_Test',status:'succeeded',livemode:false,amount_received:3500,currency:'usd',latest_charge:charge}};
test('checkout fixed price and exact reserved copy, card test only, no promo',()=>{
 const p=buildReservedArenaCheckout(i,{now:197000});
 assert.equal(p.get('line_items[0][price_data][unit_amount]'),'3500');
 assert.equal(p.get('metadata[copy_number]'),'55');
 assert.equal(p.get('metadata[owner_ref]'),'user_test');
 assert.equal(p.get('allow_promotion_codes'),'false');
 assert.equal(p.get('allowed_payment_method_types[0]'),'card');
 assert.equal(p.has('payment_method_types[0]'),false);
 assert.equal(p.has('payment_method_types'),false);
 assert.equal(p.get('line_items[0][quantity]'),'1');
 assert.throws(()=>buildReservedArenaCheckout(i,{now:199999}),/TERMS_INVALID/);
});
test('verified paid receipt exact winning copy and identity; altered payment blocked',()=>{
 assert.equal(verifyReservedArenaStripe(s,i,{paid:true}).copyNumber,55);
 for(const bad of [{...s,amount_total:2500},{...s,livemode:true},{...s,metadata:{...s.metadata,owner_ref:'user_other'}},{...s,payment_status:'unpaid'},{...s,payment_intent:{...s.payment_intent,latest_charge:{...charge,refunded:true}}},{...s,payment_intent:{...s.payment_intent,latest_charge:{...charge,created:i.expiresAt}}}])assert.throws(()=>verifyReservedArenaStripe(bad,i,{paid:true}));
 assert.throws(()=>verifyReservedArenaStripe(s,i,{paid:true,expectedSessionId:'cs_test_Other'}));
});
test('only sandbox gate, no external call disabled or live key',async()=>{
 for(const env of [{},{AJINE_RESERVED_ARENA_CHECKOUT_ENABLED:'true',STRIPE_TEST_SECRET_KEY:'sk_live_invalid'}])await assert.rejects(requestReservedArenaStripe(i,{env,fetcher:()=>assert.fail('network')}),/DISABLED/);
});
test('prepare checks verified winner, locks pair, persists intent before checkout',async()=>{
 const row={reservation_id:i.reservationId,room_id:i.roomId,copy_number:i.copyNumber,owner_ref:i.ownerRef,album_id:i.albumId,price_cents:i.priceCents,now_seconds:197000,deadline_seconds:200000};
 const commands=[];
 const db={async query(q,p){commands.push(q);if(q.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
 if(q.includes('SELECT p.id')){assert.deepEqual(p,[i.reservationId,i.ownerRef]);assert.match(q,/FOR UPDATE OF r,p/);return {rows:[row]};}
 if(q.startsWith('INSERT INTO'))return {rows:[{...row,expires_at:i.expiresAt}]};return {rows:[]};}};
 const result=await prepareReservedClaimCheckout(db,i);
 assert.equal(result.price_cents,3500);assert.equal(result.copy_number,55);assert.equal(commands.at(-1),'COMMIT');
 await assert.rejects(createReservedClaimCheckout(db,i,{env:{},request:()=>assert.fail('network')}),/DISABLED/);
});

test('Stripe rejection exposes only safe status and recognized parameter',async()=>{
 const input={...i,expiresAt:Math.floor(Date.now()/1000)+3600};
 const env={AJINE_RESERVED_ARENA_CHECKOUT_ENABLED:'true',STRIPE_TEST_SECRET_KEY:'sk_test_fake'};
 await assert.rejects(requestReservedArenaStripe(input,{env,fetcher:async()=>({ok:false,status:400,json:async()=>({error:{param:'expires_at',message:'private test secret'}})})}),/ARENA_CHECKOUT_STRIPE_HTTP_400_EXPIRES_AT/);
 await assert.rejects(requestReservedArenaStripe(input,{env,fetcher:async()=>({ok:false,status:401,json:async()=>({error:{code:'private data',message:'private test secret'}})})}),/ARENA_CHECKOUT_STRIPE_HTTP_401$/);
});

test('Endive uses a distinct stable key; bound sessions are retrieved without a new key',async()=>{
 const input={...i,expiresAt:Math.floor(Date.now()/1000)+3600};
 const env={AJINE_RESERVED_ARENA_CHECKOUT_ENABLED:'true',STRIPE_TEST_SECRET_KEY:'sk_test_fake'};
 const calls=[];
 const fetcher=async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({})};};
 await requestReservedArenaStripe(input,{env,fetcher});
 await requestReservedArenaStripe(input,{env,fetcher});
 await requestReservedArenaStripe(input,{env,fetcher,session:'cs_test_Bound'});
 const key=calls[0].options.headers['Idempotency-Key'];
 assert.equal(key,'ajine-arena-claim-endive-v1-'+i.reservationId);
 assert.equal(calls[1].options.headers['Idempotency-Key'],key);
 assert.equal(calls[2].options.headers['Idempotency-Key'],undefined);
 assert.match(calls[2].url,/cs_test_Bound/);
});
