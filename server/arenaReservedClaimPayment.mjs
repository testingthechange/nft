// Stripe test checkout for a sealed, already-awarded pair. No allocation.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const owner=/^user_[A-Za-z0-9]+$/;
const sessionId=/^cs_test_[A-Za-z0-9_]+$/;
const origin='https://thirdparty-tz9x.onrender.com';
const valid=i=>uuid.test(i?.reservationId??'')&&uuid.test(i.roomId??'')&&owner.test(i.ownerRef??'')&&
 /^ALBUM-BETA-share_[A-Za-z0-9_-]+$/.test(i.albumId??'')&&Number.isSafeInteger(i.copyNumber)&&i.copyNumber>0&&
 Number.isSafeInteger(i.priceCents)&&i.priceCents>0&&Number.isSafeInteger(i.expiresAt)&&i.expiresAt>0;
const metadata=i=>({ajine_reserved_arena:'true',reservation_id:i.reservationId,room_id:i.roomId,owner_ref:i.ownerRef,album_id:i.albumId,copy_number:String(i.copyNumber)});
export function buildReservedArenaCheckout(i,{now=Math.floor(Date.now()/1000)}={}){
 if(!valid(i)||i.expiresAt<now+1800||i.expiresAt>now+86400)throw Error('ARENA_CHECKOUT_TERMS_INVALID');
 const params=new URLSearchParams({mode:'payment','allowed_payment_method_types[0]':'card',
  'line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd',
  'line_items[0][price_data][unit_amount]':String(i.priceCents),
  'line_items[0][price_data][product_data][name]':'Block Radius Arena — Copy #'+i.copyNumber+' (TEST)',
  expires_at:String(i.expiresAt),allow_promotion_codes:'false',
  success_url:origin+'/arena?inbox=1&arena_claim='+i.reservationId+'&arena_checkout={CHECKOUT_SESSION_ID}',
  cancel_url:origin+'/arena?inbox=1'});
 for(const [k,v] of Object.entries(metadata(i)))params.set('metadata['+k+']',v);
 return params;
}
export function verifyReservedArenaStripe(session,i,{paid=false,expectedSessionId}={}){
 if(!valid(i)||!sessionId.test(session?.id??'')||(expectedSessionId&&session.id!==expectedSessionId)||
 session.livemode!==false||session.mode!=='payment'||session.currency!=='usd'||session.amount_total!==i.priceCents||
 session.amount_subtotal!==i.priceCents||session.expires_at!==i.expiresAt||
 Object.entries(metadata(i)).some(([k,v])=>session.metadata?.[k]!==v))throw Error('ARENA_CHECKOUT_STRIPE_MISMATCH');
 if(!paid){
  const url=new URL(session.url??'https://invalid.example');
  if(session.status!=='open'||session.payment_status!=='unpaid'||url.origin!=='https://checkout.stripe.com'||url.username||url.password)throw Error('ARENA_CHECKOUT_NOT_OPEN');
  return {sessionId:session.id,url:url.href};
 }
 const pi=session.payment_intent,charge=pi?.latest_charge;
 if(session.status!=='complete'||session.payment_status!=='paid'||pi?.status!=='succeeded'||pi.livemode!==false||
 pi.amount_received!==i.priceCents||pi.currency!=='usd'||!/^pi_[A-Za-z0-9]+$/.test(pi.id??'')||
 charge?.object!=='charge'||charge.payment_intent!==pi.id||charge.paid!==true||charge.captured!==true||charge.status!=='succeeded'||
 charge.amount!==i.priceCents||charge.currency!=='usd'||charge.refunded!==false||charge.amount_refunded!==0||charge.disputed!==false||
 !Number.isSafeInteger(charge.created)||charge.created>=i.expiresAt)throw Error('ARENA_CHECKOUT_PAYMENT_NOT_VERIFIED');
 return {verified:true,sessionId:session.id,paymentIntent:pi.id,paidAt:new Date(charge.created*1000).toISOString(),amountCents:i.priceCents,
  reservationId:i.reservationId,roomId:i.roomId,ownerRef:i.ownerRef,albumId:i.albumId,copyNumber:i.copyNumber};
}
export async function requestReservedArenaStripe(i,{env=process.env,fetcher=fetch,session}={}){
 if(env.AJINE_RESERVED_ARENA_CHECKOUT_ENABLED!=='true'||!env.STRIPE_TEST_SECRET_KEY?.startsWith('sk_test_'))throw Error('ARENA_CHECKOUT_DISABLED');
 if(!valid(i)||session&&!sessionId.test(session))throw Error('ARENA_CHECKOUT_TERMS_INVALID');
 const headers={Authorization:'Bearer '+env.STRIPE_TEST_SECRET_KEY};
 const url='https://api.stripe.com/v1/checkout/sessions'+(session?'/'+encodeURIComponent(session)+'?expand[]=payment_intent.latest_charge':'');
 // Endive changed the request body; do not reuse the legacy payload's key.
 // Stable across every retry of this corrected payload; existing sessions are read, never recreated.
 const opts=session?{headers}:{method:'POST',headers:{...headers,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'ajine-arena-claim-endive-v1-'+i.reservationId},body:buildReservedArenaCheckout(i)};
 const response=await fetcher(url,{...opts,signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!response.ok){
  // Never expose the Stripe message, request body, credentials, or customer data.
  const payload=await response.json().catch(()=>null),e=payload?.error;
  const codes=new Set(['api_key_expired','parameter_unknown','parameter_invalid_integer','parameter_invalid_string','parameter_missing','resource_missing','idempotency_key_in_use','account_invalid','rate_limit','invalid_request_error']);
  const params=new Map([['expires_at','EXPIRES_AT'],['success_url','SUCCESS_URL'],['cancel_url','CANCEL_URL'],['payment_method_types','PAYMENT_METHOD_TYPES'],['payment_method_types[0]','PAYMENT_METHOD_TYPES'],['allowed_payment_method_types','ALLOWED_PAYMENT_METHOD_TYPES'],['allowed_payment_method_types[0]','ALLOWED_PAYMENT_METHOD_TYPES'],['allow_promotion_codes','ALLOW_PROMOTION_CODES'],['line_items','LINE_ITEMS'],['mode','MODE']]);
  const status=Number.isInteger(response.status)&&response.status>=400&&response.status<600?response.status:502;
  const suffix=params.get(e?.param)??(codes.has(e?.code)?e.code.toUpperCase():null);
  const error='ARENA_CHECKOUT_STRIPE_HTTP_'+status+(suffix?'_'+suffix:'');
  console.warn('ARENA_SANDBOX_STRIPE_REJECTED',error);
  throw Error(error);
 }
 return response.json();
}
