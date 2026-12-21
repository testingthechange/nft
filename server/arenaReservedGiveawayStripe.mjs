// No-cost Stripe Checkout for already-awarded giveaway pairs. No payment intent,
// charge, card collection, promo-code entry, or allocation is authorized here.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sessionId=/^cs_test_[A-Za-z0-9_]+$/;
const origin='https://thirdparty-tz9x.onrender.com';
const valid=i=>uuid.test(i?.reservationId??'')&&uuid.test(i.roomId??'')&&/^user_[A-Za-z0-9]+$/.test(i.ownerRef??'')&&/^ALBUM-BETA-share_[0-9]+$/.test(i.albumId??'')&&Number.isSafeInteger(i.copyNumber)&&i.copyNumber>0&&i.priceCents===0&&Number.isSafeInteger(i.expiresAt)&&i.expiresAt>0;
const metadata=i=>({ajine_reserved_arena:'true',claim_kind:'beta_giveaway',reservation_id:i.reservationId,room_id:i.roomId,owner_ref:i.ownerRef,album_id:i.albumId,copy_number:String(i.copyNumber)});
export function buildGiveawayCheckout(i,{now=Math.floor(Date.now()/1000)}={}){
 if(!valid(i)||i.expiresAt<now+1800||i.expiresAt>now+86400)throw Error('ARENA_GIVEAWAY_TERMS_INVALID');
 const params=new URLSearchParams({mode:'payment','line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':'0','line_items[0][price_data][product_data][name]':'Block Radius — Free Beta album · Copy #'+i.copyNumber,expires_at:String(i.expiresAt),allow_promotion_codes:'false',success_url:origin+'/arena?inbox=1&beta_giveaway_claim='+i.reservationId+'&arena_checkout={CHECKOUT_SESSION_ID}',cancel_url:origin+'/arena?inbox=1'});
 for(const [k,v] of Object.entries(metadata(i)))params.set('metadata['+k+']',v);
 return params;
}
export function verifyGiveawayCheckout(s,i,{completed=false,expectedSessionId}={}){
 if(!valid(i)||!sessionId.test(s?.id??'')||(expectedSessionId&&s.id!==expectedSessionId)||s.livemode!==false||s.mode!=='payment'||s.currency!=='usd'||s.amount_total!==0||s.amount_subtotal!==0||s.expires_at!==i.expiresAt||s.payment_intent!=null||s.setup_intent!=null||Object.entries(metadata(i)).some(([k,v])=>s.metadata?.[k]!==v))throw Error('ARENA_GIVEAWAY_STRIPE_MISMATCH');
 if(!completed){const url=new URL(s.url??'https://invalid.example');if(s.status!=='open'||!['unpaid','no_payment_required'].includes(s.payment_status)||url.origin!=='https://checkout.stripe.com'||url.username||url.password)throw Error('ARENA_GIVEAWAY_CHECKOUT_NOT_OPEN');return {sessionId:s.id,url:url.href};}
 // A completed, previously bound zero-dollar session can report "paid".
 // Require explicit absence of both intents, in addition to the checks above.
 const settledFree=s.payment_status==='paid'&&expectedSessionId===s.id&&s.payment_intent===null&&s.setup_intent===null;
 if(s.status!=='complete'||(s.payment_status!=='no_payment_required'&&!settledFree))throw Error('ARENA_GIVEAWAY_NOT_COMPLETED');
 return {verified:true,kind:'free_acceptance',sessionId:s.id,amountCents:0,reservationId:i.reservationId,roomId:i.roomId,ownerRef:i.ownerRef,albumId:i.albumId,copyNumber:i.copyNumber,paymentIntent:null};
}
export async function requestGiveawayStripe(i,{env=process.env,fetcher=fetch,session}={}){
 if(env.AJINE_BETA_GIVEAWAY_CHECKOUT_ENABLED!=='true'||!env.STRIPE_TEST_SECRET_KEY?.startsWith('sk_test_')||env.AJINE_AMOY_MINT_ENABLED!=='false')throw Error('ARENA_GIVEAWAY_CHECKOUT_DISABLED');
 if(!valid(i)||session&&!sessionId.test(session))throw Error('ARENA_GIVEAWAY_TERMS_INVALID');
 const headers={Authorization:'Bearer '+env.STRIPE_TEST_SECRET_KEY,'Stripe-Version':'2023-08-16'};
 const url='https://api.stripe.com/v1/checkout/sessions'+(session?'/'+encodeURIComponent(session):'');
 const options=session?{headers}:{method:'POST',headers:{...headers,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'ajine-beta-giveaway-v1-'+i.reservationId},body:buildGiveawayCheckout(i)};
 const r=await fetcher(url,{...options,signal:AbortSignal.timeout(10000),redirect:'error'});if(!r.ok)throw Error('ARENA_GIVEAWAY_STRIPE_HTTP_'+(Number.isInteger(r.status)?r.status:502));return r.json();
}
