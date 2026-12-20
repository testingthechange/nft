import {timingSafeEqual} from 'node:crypto';
import {prepareReservedClaimCheckout,createReservedClaimCheckout,readVerifiedReservedClaimPayment} from './arenaReservedClaimAuthority.mjs';
import {runReservedPaidClaim} from './arenaPairedJournalWriter.mjs';
const path='/api/internal/arena-reserved-claim';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enabled=e=>e.AJINE_RESERVED_ARENA_CHECKOUT_ENABLED==='true'&&e.AJINE_RESERVED_ARENA_ENTRY_ENABLED==='true'&&e.STRIPE_TEST_SECRET_KEY?.startsWith('sk_test_')&&e.AJINE_CAMPAIGN_DATABASE_URL&&e.AJINE_COMMERCIAL_READONLY_DATABASE_URL&&e.AJINE_DIRECTUS_PREPRINT_READ_ENABLED==='true';
const authorised=(h,k)=>{const a=Buffer.from(h??''),b=Buffer.from('Bearer '+k);return typeof k==='string'&&k.length>=32&&a.length===b.length&&timingSafeEqual(a,b);};
const one=async(db,q,p=[])=>{const {rows}=await db.query(q,p);if(rows.length!==1)throw Error('ARENA_CLAIM_CONTEXT_INVALID');return rows[0];};
async function connect(env){const {default:pg}=await import('pg');const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:60000});await db.connect();return db;}
async function prove(registrationId,env){const {readVerifiedBetaRegistration}=await import('./pipeline1BetaNftRegistrationEvidence.mjs');return readVerifiedBetaRegistration({registrationId,env});}
export async function readClaimContext(db,{reservationId,ownerRef}){
 const r=await one(db,`SELECT h.*,p.state AS pair_state,e.id AS edition_id,e.edition_number,e.edition_quantity,e.first_copy_number,e.last_copy_number,e.backside_color,a.manifest_id,a.album_id AS current_album
 FROM ajine_private.arena_reserved_claim_checkout h
 JOIN ajine_private.arena_paired_reservations p ON (p.room_id,p.id)=(h.room_id,h.reservation_id)
 JOIN public."Edition_Micro" e ON e.id=p.album_edition
 JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign
 WHERE h.reservation_id=$1 AND h.owner_ref=$2`,[reservationId,ownerRef]);
 if(r.current_album!==r.album_id||!r.manifest_id||!['reserved','issued'].includes(r.pair_state)||r.copy_number<r.first_copy_number||r.copy_number>r.last_copy_number)throw Error('ARENA_CLAIM_CONTEXT_INVALID');
 return {reservationId:r.reservation_id,roomId:r.room_id,ownerRef:r.owner_ref,albumId:r.album_id,copyNumber:r.copy_number,priceCents:r.price_cents,manifestId:r.manifest_id,
  edition:{editionId:r.edition_id,editionNumber:r.edition_number,quantity:r.edition_quantity,firstCopy:r.first_copy_number,lastCopy:r.last_copy_number,backsideColor:r.backside_color,arenaReservedClaimId:r.reservation_id}};
}
export async function arenaReservedClaimBridge(req,res,p,json,readJson,{env=process.env,openDb=connect,registrationProof=prove,prepare=prepareReservedClaimCheckout,checkout=createReservedClaimCheckout,payment=readVerifiedReservedClaimPayment,issue=runReservedPaidClaim,context=readClaimContext}={}){
 if(p!==path)return false;
 if(req.method!=='POST'||req.headers.origin||!authorised(req.headers.authorization,env.AJINE_RESERVED_ARENA_CLAIM_BRIDGE_TOKEN)){json(res,401,{ok:false});return true;}
 if(!enabled(env)){json(res,503,{ok:false,error:'ARENA_CLAIM_DISABLED'});return true;}
 let db;
 try{
  const b=await readJson(req);
  if(b?.action==='ready'){json(res,200,{ok:true,ready:true,sandbox:true});return true;}
  if(!['prepare','checkout','payment','issue'].includes(b?.action)||!uuid.test(b.reservationId??'')||!/^user_[A-Za-z0-9]+$/.test(b.ownerRef??'')||b.ownerRef.length>128)throw Error('ARENA_CLAIM_INPUT_INVALID');
  const i={reservationId:b.reservationId,ownerRef:b.ownerRef};
  db=await openDb(env);
  if(b.action==='prepare'){await prepare(db,i);json(res,200,{ok:true,terms:await context(db,i)});}
  else if(b.action==='checkout'){json(res,200,{ok:true,checkout:await checkout(db,i,{env})});}
  else{
   const verified=await payment(db,i,{env}),terms=await context(db,i);
   if(verified.reservationId!==terms.reservationId||verified.copyNumber!==terms.copyNumber||verified.amountCents!==terms.priceCents||verified.ownerRef!==terms.ownerRef||verified.albumId!==terms.albumId)throw Error('ARENA_CLAIM_PAYMENT_CONFLICT');
   if(b.action==='payment')json(res,200,{ok:true,payment:verified,terms});
   else{
    if(!/^[1-9][0-9]*$/.test(String(b.registrationId??'')))throw Error('ARENA_CLAIM_REGISTRATION_INVALID');
    const registration=await registrationProof(String(b.registrationId),env);
    json(res,200,{ok:true,claim:await issue(db,{payment:verified,registration})});
   }
  }
 }catch(e){json(res,409,{ok:false,error:/^ARENA_[A-Z0-9_]{3,80}$/.test(e.message??'')?e.message:'ARENA_CLAIM_BLOCKED'});}
 finally{if(db)await db.end().catch(()=>{});}
 return true;
}
