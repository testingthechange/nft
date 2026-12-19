import {timingSafeEqual} from 'node:crypto';
import {runArenaStandardAuthority} from './arenaStandardCheckoutAuthority.mjs';

export const ARENA_STANDARD_CHECKOUT_PATH='/api/internal/arena-standard/checkout';
const equal=(provided,expected)=>provided.length===expected.length&&timingSafeEqual(provided,expected);
const validId=/^cs_test_[A-Za-z0-9_]+$/;
export function verifyArenaStandardStripe(session,i,sessionId){
 if(!validId.test(sessionId??'')||session?.id!==sessionId||session.livemode!==false||session.mode!=='payment'||
  session.currency!=='usd'||session.amount_total!==i.priceCents||session.metadata?.ajine_micro_hold!==i.holdId||
  session.metadata?.share_id!==i.albumId.replace(/^ALBUM-BETA-/,'')||
  session.metadata?.clerk_user_id!==i.ownerRef||session.metadata?.quantity!=='1'||session.metadata?.ajine_arena_standard!=='true')
   throw Error('ARENA_STANDARD_STRIPE_MISMATCH');
 return {verified:true,holdId:i.holdId,albumId:i.albumId,ownerRef:i.ownerRef,sessionId,
  sessionStatus:session.status,paymentStatus:session.payment_status,amountCents:session.amount_total,
  paymentIntent:typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent?.id};
}
async function stripeSession(id,env){
 if(!validId.test(id??'')||!env.STRIPE_TEST_SECRET_KEY?.startsWith('sk_test_'))throw Error('ARENA_STANDARD_STRIPE_UNAVAILABLE');
 const response=await fetch('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(id),{
  headers:{Authorization:'Bearer '+env.STRIPE_TEST_SECRET_KEY},signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!response.ok)throw Error('ARENA_STANDARD_STRIPE_UNAVAILABLE');
 return response.json();
}
async function connect(env,key){
 if(!env[key])throw Error('ARENA_STANDARD_DATABASE_UNAVAILABLE');
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString:env[key],connectionTimeoutMillis:5000,statement_timeout:10000});
 await db.connect();return db;
}
// A paid Stripe session alone does not issue stock. Verify the exact
// immutable commercial registration, its ownership projection and the hold snapshot.
async function registrationProof(i,h,e,registrationId,env){
 if(!/^[1-9][0-9]*$/.test(String(registrationId??'')))throw Error('ARENA_STANDARD_REGISTRATION_INVALID');
 const {readVerifiedBetaRegistration}=await import('./pipeline1BetaNftRegistrationEvidence.mjs');
 const verified=await readVerifiedBetaRegistration({registrationId,env});
 const db=await connect(env,'AJINE_COMMERCIAL_READONLY_DATABASE_URL');
 try{
  await db.query('BEGIN READ ONLY');
  if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
  const {rows}=await db.query('SELECT stripe_session_id,arena_slot_number,micro_edition_snapshot FROM public.ajine_sandbox_registrations WHERE id::text=$1',[String(registrationId)]);
  const r=rows[0];
  if(rows.length!==1||r.stripe_session_id!==e.sessionId||r.arena_slot_number!==0||
    r.micro_edition_snapshot?.arenaStandardHoldId!==i.holdId||r.micro_edition_snapshot?.editionId!==i.editionId||
    verified.albumId!==i.albumId||verified.registeredOwnerId!==i.ownerRef||verified.copyNumber!=='COPY-BETA-'+h.copyNumber||
    verified.pricePaidCents!==i.priceCents||verified.registrationVerified!==true||verified.paymentRecordMatched!==true||verified.ownershipVerified!==true)throw Error('ARENA_STANDARD_REGISTRATION_MISMATCH');
  return {...e,registrationId:String(registrationId),registrationVerified:true,copyNumber:h.copyNumber};
 }finally{await db.end();}
}
export async function arenaStandardCheckoutRoute(req,res,path,json,readJson,{env=process.env,open=()=>connect(env,'AJINE_CAMPAIGN_DATABASE_URL'),retrieve=id=>stripeSession(id,env),prove=(...args)=>registrationProof(...args,env),run=runArenaStandardAuthority}={}){
 if(path!==ARENA_STANDARD_CHECKOUT_PATH)return false;
 if(req.method!=='POST'){json(res,405,{ok:false,error:'method_not_allowed'});return true;}
 const key=env.AJINE_ARENA_STANDARD_CHECKOUT_TOKEN||'';
 if(key.length<32||!equal(Buffer.from(String(req.headers.authorization||'')),Buffer.from('Bearer '+key))){
  json(res,401,{ok:false,error:'unauthorized'});return true;
 }
 if(env.AJINE_ARENA_STANDARD_PERPETUAL_ENABLED!=='true'||!env.STRIPE_TEST_SECRET_KEY?.startsWith('sk_test_')||
 !env.AJINE_COMMERCIAL_READONLY_DATABASE_URL||env.AJINE_DIRECTUS_PREPRINT_READ_ENABLED!=='true'){
  json(res,503,{ok:false,error:'arena_standard_disabled'});return true;
 }
 let body;try{body=await readJson(req);}catch(error){json(res,error.http||400,{ok:false,error:'invalid_request'});return true;}
 const {action,identity:i,sessionId,registrationId}=body??{};
 if(!['reserve','read','bind','issue','release'].includes(action)||!i||typeof i.albumId!=='string'||!/^ALBUM-BETA-share_[0-9]+$/.test(i.albumId)||!/^user_[A-Za-z0-9]+$/.test(i.ownerRef??'')){
  json(res,400,{ok:false,error:'invalid_request'});return true;
 }
 let db;
 try{
  db=await open();
  let evidence;
  if(['bind','issue','release'].includes(action)){
   const h=await run(db,{action:'read',identity:i});
   const id=action==='bind'?sessionId:h.sessionId;
   if(!validId.test(id??'')||(action!=='bind'&&sessionId!==id))throw Error('ARENA_STANDARD_SESSION_MISMATCH');
   evidence=verifyArenaStandardStripe(await retrieve(id),i,id);
   if(action==='bind'&&!['open','complete'].includes(evidence.sessionStatus))throw Error('ARENA_STANDARD_BIND_STATE');
   if(action==='issue'){
    if(evidence.paymentStatus!=='paid'||evidence.sessionStatus!=='complete')throw Error('ARENA_STANDARD_PAYMENT_REQUIRED');
    evidence=await prove(i,h,evidence,registrationId);
   }
  }
  const hold=await run(db,{action,identity:i,sessionId,evidence});
  json(res,200,{ok:true,hold});
 }catch{json(res,409,{ok:false,error:'arena_standard_authority_blocked'});}
 finally{if(db)await db.end().catch(()=>{});}
 return true;
}
