import {requestGiveawayStripe,verifyGiveawayCheckout} from './arenaReservedGiveawayStripe.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const user=/^user_[A-Za-z0-9]+$/;
const one=async(db,q,p=[])=>{const {rows}=await db.query(q,p);if(rows.length!==1)throw Error('ARENA_GIVEAWAY_CONTEXT_INVALID');return rows[0];};
const id=h=>({reservationId:h.reservation_id,roomId:h.room_id,ownerRef:h.owner_ref,albumId:h.album_id,copyNumber:h.copy_number,priceCents:h.price_cents,expiresAt:h.expires_at});
const guard=(i,env)=>{if(!uuid.test(i?.reservationId??'')||!user.test(i.ownerRef??'')||i.ownerRef.length>128)throw Error('ARENA_GIVEAWAY_INPUT_INVALID');if(env.AJINE_BETA_GIVEAWAY_CHECKOUT_ENABLED!=='true'||env.AJINE_AMOY_MINT_ENABLED!=='false'||!env.STRIPE_TEST_SECRET_KEY?.startsWith('sk_test_'))throw Error('ARENA_GIVEAWAY_CHECKOUT_DISABLED');};
async function tx(db,fn){await db.query('BEGIN');try{if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');await db.query("SET LOCAL lock_timeout='5s'");const out=await fn();await db.query('COMMIT');return out;}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}}
export async function prepareGiveawayCheckout(db,input,{env=process.env}={}){
 guard(input,env);const {reservationId,ownerRef}=input;
 return tx(db,async()=>{
  const r=await one(db,`SELECT p.id AS reservation_id,p.room_id,p.copy_number,n.owner_ref,a.album_id,t.price_cents,
   floor(extract(epoch FROM clock_timestamp()))::int AS now_seconds,floor(extract(epoch FROM t.claim_deadline))::int AS deadline_seconds
   FROM ajine_private.arena_reserved_drop_awards w JOIN ajine_private.arena_reserved_room_entries n ON (n.room_id,n.id)=(w.room_id,w.entry_id)
   JOIN ajine_private.arena_paired_reservations p ON (p.room_id,p.id)=(w.room_id,w.reservation_id)
   JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=w.room_id JOIN public."Arena_Rooms" r ON r.id=t.room_id
   JOIN public."Edition_Micro" e ON e.id=t.album_edition JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign
   JOIN ajine_private.arena_reserved_drop_runs d ON d.room_id=t.room_id
   WHERE p.id=$1 AND n.owner_ref=$2 AND r.state='claim_open' AND p.state='reserved' AND p.rarity_tier='Common'
   AND t.distribution_type='giveaway' AND t.price_cents=0 AND r.price_cents=0 AND t.entry_capacity=t.offer_quantity
   AND d.entrant_count=t.entry_capacity AND d.winner_count=t.offer_quantity AND d.release_count=0
   AND r.reservation_request->>'status'='succeeded' AND t.claim_deadline>clock_timestamp()
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.reserved_pairs) pair WHERE pair->>'reservationId'=p.id::text AND pair->>'microRarity'='Common' AND pair->>'macroRarity'='Common')
   FOR UPDATE OF r,p`,[reservationId,ownerRef]);
  if(input.roomId && (input.roomId!==r.room_id||input.albumId!==r.album_id))throw Error("ARENA_GIVEAWAY_ROOM_CONFLICT");
  const prior=(await db.query('SELECT * FROM ajine_private.arena_reserved_giveaway_checkout WHERE reservation_id=$1',[reservationId])).rows[0];
  if(prior){if(['reservation_id','room_id','owner_ref','album_id','copy_number','price_cents'].some(k=>prior[k]!==r[k])||prior.issued_at||prior.expires_at>r.deadline_seconds||prior.expires_at<=r.now_seconds)throw Error('ARENA_GIVEAWAY_INTENT_CONFLICT');return prior;}
  const expires=Math.min(r.deadline_seconds,r.now_seconds+23*3600);if(expires-r.now_seconds<1860)throw Error('ARENA_GIVEAWAY_WINDOW_TOO_SHORT');
  return one(db,`INSERT INTO ajine_private.arena_reserved_giveaway_checkout(reservation_id,room_id,owner_ref,album_id,copy_number,price_cents,expires_at) VALUES($1,$2,$3,$4,$5,0,$6) RETURNING *`,[reservationId,r.room_id,ownerRef,r.album_id,r.copy_number,expires]);
 });
}
export async function createGiveawayCheckout(db,input,{env=process.env,request=requestGiveawayStripe}={}){
 const h=await prepareGiveawayCheckout(db,input,{env}),i=id(h);const session=await request(i,{env,session:h.stripe_session_id??undefined});
 const completed=session.status==='complete'&&session.payment_status==='no_payment_required';const verified=verifyGiveawayCheckout(session,i,{completed,expectedSessionId:h.stripe_session_id??undefined});
 await tx(db,async()=>{const saved=await one(db,`UPDATE ajine_private.arena_reserved_giveaway_checkout SET stripe_session_id=$2 WHERE reservation_id=$1 AND owner_ref=$3 AND issued_at IS NULL AND (stripe_session_id IS NULL OR stripe_session_id=$2) RETURNING stripe_session_id`,[i.reservationId,verified.sessionId,i.ownerRef]);if(saved.stripe_session_id!==verified.sessionId)throw Error('ARENA_GIVEAWAY_SESSION_CONFLICT');});
 return {reservationId:i.reservationId,copyNumber:i.copyNumber,priceCents:0,completed,sessionId:verified.sessionId,...(!completed?{url:verified.url}:{})};
}
// Persist the first server-verified completed $0 order, then replay the same receipt.
export async function readVerifiedGiveawayCheckout(db,input,{env=process.env,request=requestGiveawayStripe}={}){
 guard(input,env);if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const h=await one(db,'SELECT * FROM ajine_private.arena_reserved_giveaway_checkout WHERE reservation_id=$1 AND owner_ref=$2',[input.reservationId,input.ownerRef]);
 if(input.roomId && (input.roomId!==h.room_id||input.albumId!==h.album_id))throw Error("ARENA_GIVEAWAY_ROOM_CONFLICT");
 if(!h.stripe_session_id)throw Error('ARENA_GIVEAWAY_SESSION_REQUIRED');const i=id(h);
 const verified=verifyGiveawayCheckout(await request(i,{env,session:h.stripe_session_id}),i,{completed:true,expectedSessionId:h.stripe_session_id});
 const saved=await tx(db,()=>one(db,`UPDATE ajine_private.arena_reserved_giveaway_checkout SET verified_at=COALESCE(verified_at,clock_timestamp()) WHERE reservation_id=$1 AND owner_ref=$2 AND stripe_session_id=$3 AND (verified_at IS NOT NULL OR clock_timestamp()<to_timestamp(expires_at)) RETURNING verified_at`,[i.reservationId,i.ownerRef,h.stripe_session_id]));
 return {...verified,acceptedAt:new Date(saved.verified_at).toISOString(),transactionRef:'GIVEAWAY-'+i.reservationId};
}
