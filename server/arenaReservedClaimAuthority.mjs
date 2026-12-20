import {requestReservedArenaStripe,verifyReservedArenaStripe} from './arenaReservedClaimPayment.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const user=/^user_[A-Za-z0-9]+$/;
const one=async(db,q,p=[])=>{const {rows}=await db.query(q,p);if(rows.length!==1)throw Error('ARENA_CLAIM_NOT_FOUND');return rows[0];};
const identity=h=>({reservationId:h.reservation_id,roomId:h.room_id,ownerRef:h.owner_ref,albumId:h.album_id,copyNumber:h.copy_number,priceCents:h.price_cents,expiresAt:h.expires_at});
async function tx(db,fn){await db.query('BEGIN');try{if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');await db.query("SET LOCAL lock_timeout='5s'");const result=await fn();await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}}
export async function prepareReservedClaimCheckout(db,{reservationId,ownerRef}={}){
 if(!uuid.test(reservationId??'')||!user.test(ownerRef??''))throw Error('ARENA_CLAIM_INVALID');
 return tx(db,async()=>{
  const r=await one(db,`SELECT p.id AS reservation_id,p.room_id,p.copy_number,n.owner_ref,a.album_id,t.price_cents,
   floor(extract(epoch FROM clock_timestamp()))::int AS now_seconds,
   floor(extract(epoch FROM t.claim_deadline))::int AS deadline_seconds
   FROM ajine_private.arena_reserved_drop_awards w
   JOIN ajine_private.arena_reserved_room_entries n ON (n.room_id,n.id)=(w.room_id,w.entry_id)
   JOIN ajine_private.arena_paired_reservations p ON (p.room_id,p.id)=(w.room_id,w.reservation_id)
   JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=w.room_id
   JOIN public."Arena_Rooms" r ON r.id=t.room_id
   JOIN public."Edition_Micro" e ON e.id=t.album_edition
   JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign
   WHERE w.reservation_id=$1 AND n.owner_ref=$2 AND r.state='claim_open' AND p.state='reserved'
   AND t.distribution_type='purchase_offer' AND t.price_cents>0 AND r.price_cents=t.price_cents
   AND r.reservation_request->>'status'='succeeded' AND t.claim_deadline>clock_timestamp()
   FOR UPDATE OF r,p`,[reservationId,ownerRef]);
  const prior=(await db.query('SELECT * FROM ajine_private.arena_reserved_claim_checkout WHERE reservation_id=$1',[reservationId])).rows[0];
  if(prior){
   if(['reservation_id','room_id','copy_number','owner_ref','album_id','price_cents'].some(k=>prior[k]!==r[k])||prior.issued_at||prior.expires_at>r.deadline_seconds||prior.expires_at<=r.now_seconds)throw Error('ARENA_CLAIM_INTENT_CONFLICT');
   return prior;
  }
  const expires=Math.min(r.deadline_seconds,r.now_seconds+23*3600);
  if(expires-r.now_seconds<1860)throw Error('ARENA_CLAIM_WINDOW_TOO_SHORT');
  return one(db,`INSERT INTO ajine_private.arena_reserved_claim_checkout(reservation_id,room_id,owner_ref,album_id,copy_number,price_cents,expires_at)
  VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[reservationId,r.room_id,ownerRef,r.album_id,r.copy_number,r.price_cents,expires]);
 });
}
// Not exposed to public HTTP until the commercial ownership handoff is wired.
// An intent is committed before Stripe; a lost response reuses its idempotency key.
export async function createReservedClaimCheckout(db,input,{env=process.env,request=requestReservedArenaStripe}={}){
 if(env.AJINE_RESERVED_ARENA_CHECKOUT_ENABLED!=='true')throw Error('ARENA_CHECKOUT_DISABLED');
 const h=await prepareReservedClaimCheckout(db,input),i=identity(h);
 const session=await request(i,{env,session:h.stripe_session_id??undefined});
 const paid=session.status==='complete'&&session.payment_status==='paid';
 const verified=verifyReservedArenaStripe(session,i,{paid,expectedSessionId:h.stripe_session_id??undefined});
 await tx(db,async()=>{
  const saved=await one(db,`UPDATE ajine_private.arena_reserved_claim_checkout SET stripe_session_id=$2
   WHERE reservation_id=$1 AND owner_ref=$3 AND issued_at IS NULL AND (stripe_session_id IS NULL OR stripe_session_id=$2) RETURNING stripe_session_id`,[i.reservationId,verified.sessionId,i.ownerRef]);
  if(saved.stripe_session_id!==verified.sessionId)throw Error('ARENA_CLAIM_BIND_CONFLICT');
 });
 return {reservationId:i.reservationId,copyNumber:i.copyNumber,priceCents:i.priceCents,paid,sessionId:verified.sessionId,...(!paid?{url:verified.url}:{})};
}
export async function readVerifiedReservedClaimPayment(db,{reservationId,ownerRef},{env=process.env,request=requestReservedArenaStripe}={}){
 if(!uuid.test(reservationId??'')||!user.test(ownerRef??''))throw Error('ARENA_CLAIM_INVALID');
 if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const h=await one(db,'SELECT * FROM ajine_private.arena_reserved_claim_checkout WHERE reservation_id=$1 AND owner_ref=$2',[reservationId,ownerRef]);
 if(!h.stripe_session_id)throw Error('ARENA_CLAIM_SESSION_REQUIRED');
 const i=identity(h);
 return verifyReservedArenaStripe(await request(i,{env,session:h.stripe_session_id}),i,{paid:true,expectedSessionId:h.stripe_session_id});
}

