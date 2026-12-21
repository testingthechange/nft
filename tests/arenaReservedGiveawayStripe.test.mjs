import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGiveawayCheckout,verifyGiveawayCheckout,requestGiveawayStripe} from '../server/arenaReservedGiveawayStripe.mjs';
import {createGiveawayCheckout,prepareGiveawayCheckout,readVerifiedGiveawayCheckout} from '../server/arenaReservedGiveawayAuthority.mjs';
const i={reservationId:'12345678-1234-1234-1234-123456789abc',roomId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',ownerRef:'user_Beta',albumId:'ALBUM-BETA-share_899098',copyNumber:21,priceCents:0,expiresAt:200000};
const s={id:'cs_test_Free',mode:'payment',livemode:false,currency:'usd',amount_total:0,amount_subtotal:0,expires_at:i.expiresAt,metadata:{ajine_reserved_arena:'true',claim_kind:'beta_giveaway',reservation_id:i.reservationId,room_id:i.roomId,owner_ref:i.ownerRef,album_id:i.albumId,copy_number:'21'},status:'complete',payment_status:'no_payment_required',payment_intent:null,setup_intent:null};
const env={AJINE_BETA_GIVEAWAY_CHECKOUT_ENABLED:'true',AJINE_AMOY_MINT_ENABLED:'false',STRIPE_TEST_SECRET_KEY:'sk_test_fixture'};
test('zero-cost Checkout has no card collection and no user-entered promotion code',()=>{const p=buildGiveawayCheckout(i,{now:190000});assert.equal(p.get('line_items[0][price_data][unit_amount]'),'0');assert.equal(p.get('allow_promotion_codes'),'false');assert.ok(![...p.keys()].some(k=>/payment_method_types|setup_intent|payment_intent/.test(k)));assert.match(p.get('success_url'),/beta_giveaway_claim=/);assert.throws(()=>buildGiveawayCheckout({...i,priceCents:2500},{now:190000}));});
test('completed free order produces free acceptance, never a payment intent',()=>{const r=verifyGiveawayCheckout(s,i,{completed:true,expectedSessionId:s.id});assert.equal(r.kind,'free_acceptance');assert.equal(r.amountCents,0);assert.equal(r.paymentIntent,null);assert.equal(r.copyNumber,21);});
test('reject nonzero, unpaid, card or wrong identity and unfinished orders',()=>{for(const x of [{...s,amount_total:1},{...s,amount_subtotal:2500},{...s,payment_status:'unpaid'},{...s,livemode:true},{...s,payment_intent:'pi_Fake'},{...s,setup_intent:'seti_x'},{...s,status:'open'},{...s,metadata:{...s.metadata,owner_ref:'user_Other'}},{...s,id:'cs_test_Other'}])assert.throws(()=>verifyGiveawayCheckout(x,i,{completed:true,expectedSessionId:s.id}));});
test('open session is accepted only for exact Stripe checkout origin and no payment',()=>{const open={...s,status:'open',url:'https://checkout.stripe.com/c/pay/free'};assert.equal(verifyGiveawayCheckout(open,i).url,open.url);assert.throws(()=>verifyGiveawayCheckout({...open,url:'https://example.org'},i));});
test('disabled unless independent opt-in, sandbox key and explicit no-mint gate',async()=>{for(const e of [{},{...env,AJINE_AMOY_MINT_ENABLED:'true'},{...env,AJINE_AMOY_MINT_ENABLED:undefined},{...env,STRIPE_TEST_SECRET_KEY:'sk_live_no'}]){await assert.rejects(requestGiveawayStripe(i,{env:e,fetcher:()=>assert.fail('network')}),/DISABLED/);await assert.rejects(prepareGiveawayCheckout({},i,{env:e}),/DISABLED/);}});
test('requires exact full Common/Common awarded room and sealed owner before intent',async()=>{const q=[];const intent={reservation_id:i.reservationId,room_id:i.roomId,owner_ref:i.ownerRef,album_id:i.albumId,copy_number:21,price_cents:0,expires_at:200000};const row={...intent,now_seconds:190000,deadline_seconds:200000};const db={query:async(sql,args)=>{q.push(sql);if(sql.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};if(sql.includes('FROM ajine_private.arena_reserved_drop_awards')){assert.deepEqual(args,[i.reservationId,i.ownerRef]);assert.match(sql,/d.entrant_count=t.entry_capacity/);assert.match(sql,/p.rarity_tier='Common'/);assert.match(sql,/microRarity'='Common'/);return {rows:[row]};}if(sql.startsWith('SELECT * FROM'))return {rows:[]};if(sql.startsWith('INSERT INTO'))return {rows:[intent]};return {rows:[]};}};assert.deepEqual(await prepareGiveawayCheckout(db,i,{env}),intent);assert.equal(q.at(-1),'COMMIT');});
test('verification stores server acceptance once and returns explicit non-payment reference',async()=>{const intent={reservation_id:i.reservationId,room_id:i.roomId,owner_ref:i.ownerRef,album_id:i.albumId,copy_number:21,price_cents:0,expires_at:i.expiresAt,stripe_session_id:s.id};const at=new Date('2026-12-21T02:00:00Z');const db={query:async sql=>({rows:sql.includes('current_database')?[{name:'ajine_nft_postgres'}]:sql.startsWith('SELECT *')?[intent]:sql.startsWith('UPDATE')?[{verified_at:at}]:[]})};const r=await readVerifiedGiveawayCheckout(db,i,{env,request:async(_,{session})=>{assert.equal(session,s.id);return s;}});assert.equal(r.acceptedAt,at.toISOString());assert.equal(r.transactionRef,'GIVEAWAY-'+i.reservationId);assert.equal(r.paymentIntent,null);});
test('paid status only qualifies for the bound completed test session with both amounts zero and no intents',()=>{
 const free={...s,payment_status:'paid'};
 const opts={completed:true,expectedSessionId:s.id};
 assert.equal(verifyGiveawayCheckout(free,i,opts).kind,'free_acceptance');
 assert.throws(()=>verifyGiveawayCheckout(free,i,{completed:true}));
 for(const change of [{status:'open'},{status:'expired'},{id:'cs_test_other'},{livemode:true},{amount_total:1},{amount_subtotal:1},{payment_intent:'pi_bad'},{setup_intent:'seti_bad'},{payment_intent:undefined},{metadata:{...s.metadata,owner_ref:'user_Other'}}]){
  assert.throws(()=>verifyGiveawayCheckout({...free,...change},i,opts));
 }
});
test('retry after return reuses saved $0 checkout and verifies the same copy',async()=>{
 const intent={reservation_id:i.reservationId,room_id:i.roomId,owner_ref:i.ownerRef,album_id:i.albumId,copy_number:21,price_cents:0,expires_at:i.expiresAt,stripe_session_id:s.id};
 const db={async query(sql){
  assert.ok(!sql.startsWith('INSERT'));
  if(sql.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(sql.includes('FROM ajine_private.arena_reserved_drop_awards'))return {rows:[{...intent,now_seconds:190000,deadline_seconds:210000}]};
  return {rows:[{...intent,verified_at:new Date()}]};
 }};
 const request=async(_,{session})=>{assert.equal(session,s.id);return {...s,payment_status:'paid'};};
 const checkout=await createGiveawayCheckout(db,i,{env,request});
 assert.equal(checkout.completed,true);
 assert.equal(checkout.url,undefined);
 const receipt=await readVerifiedGiveawayCheckout(db,i,{env,request});
 assert.equal(receipt.amountCents,0);
 assert.equal(receipt.paymentIntent,null);
 assert.equal(receipt.copyNumber,i.copyNumber);
});
