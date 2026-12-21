import {readGiftEdition,deliverGift} from './projectGiveDelivery.mjs';
import {timingSafeEqual} from 'node:crypto';
import {createGiveawayCheckout,readVerifiedGiveawayCheckout} from './arenaReservedGiveawayAuthority.mjs';

const roomId='f5f046fe-8903-4549-8930-ce1543032c37';
const albumId='ALBUM-BETA-share_899098';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
async function connect(env){
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:15000});
 await db.connect();
 return db;
}

export async function giveawayBridge(req,res,path,json,readJson,{
 env=process.env,openDb=connect,checkout=createGiveawayCheckout,receipt=readVerifiedGiveawayCheckout,context=readGiftEdition,deliver=deliverGift
}={}){
 if(path!=='/api/internal/arena-beta-giveaway')return false;
 const send=(status,data={ok:false})=>{json(res,status,data);return true;};
 const key=env.AJINE_RESERVED_ARENA_CLAIM_BRIDGE_TOKEN;
 const actual=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+key);
 if(req.method!=='POST'||req.headers.origin||!key||key.length<32||
    actual.length!==expected.length||!timingSafeEqual(actual,expected))return send(401);
 if(env.AJINE_BETA_GIVEAWAY_CHECKOUT_ENABLED!=='true'||env.AJINE_AMOY_MINT_ENABLED!=='false'||
    env.AJINE_RESERVED_ARENA_ENTRY_ENABLED!=='true'||!env.STRIPE_TEST_SECRET_KEY?.startsWith('sk_test_')||
    !env.AJINE_CAMPAIGN_DATABASE_URL)return send(503);
 let db;
 try{
  const {action,reservationId,ownerRef,registrationId}=await readJson(req);
  const delivery=env.AJINE_PROJECT_GIVE_DELIVERY_ENABLED==='true'&&env.AJINE_DIRECTUS_PREPRINT_READ_ENABLED==='true'&&Boolean(env.AJINE_COMMERCIAL_READONLY_DATABASE_URL);
  if(action==='notices'&&delivery){
   db=await openDb(env);
   const {rows}=await db.query(`SELECT DISTINCT n.owner_ref AS "ownerRef", t.claim_deadline AS "claimDeadline"
 FROM ajine_private.arena_reserved_room_terms t
 JOIN public."Arena_Rooms" r ON r.id=t.room_id
 JOIN public."Edition_Micro" e ON e.id=t.album_edition
 JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign
 JOIN ajine_private.arena_reserved_drop_runs d ON d.room_id=t.room_id
 JOIN ajine_private.arena_reserved_drop_awards w ON w.room_id=t.room_id
 JOIN ajine_private.arena_reserved_room_entries n ON (n.room_id,n.id)=(w.room_id,w.entry_id)
 JOIN ajine_private.arena_paired_reservations p ON (p.room_id,p.id)=(w.room_id,w.reservation_id)
 WHERE r.id=$1 AND a.album_id=$2 AND r.state='claim_open' AND t.claim_deadline>now()
 AND t.distribution_type='giveaway' AND t.price_cents=0 AND r.price_cents=0
 AND t.entry_capacity=10 AND t.entry_capacity=t.offer_quantity AND d.entrant_count=t.entry_capacity
 AND d.winner_count=t.offer_quantity AND d.release_count=0
 AND r.reservation_request->>'status'='succeeded' AND p.state='reserved'`,[roomId,albumId]);
   if(rows.length>2)return send(409);
   return send(200,{ok:true,sandbox:true,roomId,albumId,participants:rows});
  }
  if(action==='ready')return send(200,{ok:true,sandbox:true,roomId,albumId,delivery});
  if(!(['checkout','complete'].includes(action)||(delivery&&['acceptance','issue'].includes(action)))||typeof reservationId!=='string'||!uuid.test(reservationId)||
     typeof ownerRef!=='string'||!/^user_[A-Za-z0-9]{1,123}$/.test(ownerRef))return send(400);
  db=await openDb(env);
  const input={reservationId,ownerRef,roomId,albumId};
  if(action==='checkout')return send(200,{ok:true,sandbox:true,checkout:await checkout(db,input,{env})});
  const r=await receipt(db,input,{env});
  if(r.kind!=='free_acceptance'||r.verified!==true||r.ownerRef!==ownerRef||r.amountCents!==0||
     r.paymentIntent!==null||r.roomId!==roomId||r.albumId!==albumId||r.reservationId!==reservationId)return send(409);
  if(action==='acceptance')return send(200,{ok:true,sandbox:true,receipt:r,...await context(db,r)});
  if(action==='issue'){
   if(typeof registrationId!=='string'||!/^[1-9][0-9]*$/.test(registrationId))return send(400);
   await context(db,r);
   const claim=await deliver(db,r,registrationId,env);
   return send(200,{ok:true,sandbox:true,claim});
  }
  return send(200,{ok:true,sandbox:true,accepted:true,issued:false,reservationId,copyNumber:r.copyNumber});
 }catch(error){
  // Only fixed internal codes, never Stripe data, identifiers or raw errors.
  const code=error?.message;
  console.warn('PROJECT_GIVE_BRIDGE_HELD',typeof code==='string'&&/^(?:ARENA_GIVEAWAY_|GIFT_)[A-Z0-9_]{1,60}$/.test(code)?code:'INTERNAL');
  return send(409);
 }
 finally{if(db)await db.end().catch(()=>{});}
}
