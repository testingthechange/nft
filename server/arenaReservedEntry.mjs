import {isFiveSeatTest,projectRoom,testMembers} from './projectGiveSeats.mjs';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import {verifyClerkRegistrationIdentity} from './arenaEntryIdentity.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const origin='https://thirdparty-tz9x.onrender.com';
const base='/api/arena/reserved-rooms';
const admin='/api/admin/arena-room-open';
const owner=/^user_[A-Za-z0-9]+$/;
const fail=(message,http=409)=>Object.assign(Error(message),{http});
const rows=async(db,q,p=[]) => (await db.query(q,p)).rows;
const one=async(db,q,p=[])=>{const r=await rows(db,q,p);if(r.length!==1)throw fail('ROOM_NOT_FOUND',404);return r[0];};
const auth=(header,token)=>{const a=Buffer.from(header||''),b=Buffer.from('Bearer '+token);return typeof token==='string'&&token.length>=32&&a.length===b.length&&timingSafeEqual(a,b);};
const projection=`SELECT r.id,r.room_number,r.state,r.reserved_pairs,r.reservation_request,t.offer_quantity,t.entry_capacity,t.distribution_type,t.price_cents,r.price_cents AS room_price_cents,t.drop_at,t.claim_deadline,e.edition_number,e.edition_quantity,a.album_id,a.manifest_id,a.album_title,a.artist_name,a.source_artwork_url,
 (SELECT count(*)::int FROM ajine_private.arena_reserved_room_entries en WHERE en.room_id=r.id) AS entered,
 ARRAY(SELECT (to_jsonb(en)->>'seat_number')::int FROM ajine_private.arena_reserved_room_entries en WHERE en.room_id=r.id AND to_jsonb(en)->>'seat_number' IS NOT NULL ORDER BY 1) AS occupied_seats,
 EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='ajine_private.arena_reserved_room_entries'::regclass AND attname='seat_number' AND attnotnull AND NOT attisdropped) AS seat_schema_ready,
 to_regclass('ajine_private.arena_owner_slot_unique') IS NOT NULL AS owner_slots_ready,
 clock_timestamp() AS now
 FROM public."Arena_Rooms" r JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=r.id JOIN public."Edition_Micro" e ON e.id=t.album_edition JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign
 WHERE r.state IN ('reserved','entry_open','claim_open','closed') AND r.reservation_request->>'status'='succeeded'`;
const readyPrice=r=>Number.isSafeInteger(r.price_cents)&&r.price_cents===r.room_price_cents&&(r.distribution_type==='giveaway'?r.price_cents===0:r.distribution_type==='purchase_offer'&&r.price_cents>0);
export function publicRoom(r){
 const priced=readyPrice(r);
 const occupied=r.occupied_seats??[];
 const seatSelectionReady=r.seat_schema_ready===true&&occupied.length===r.entered&&new Set(occupied).size===occupied.length&&occupied.every(n=>Number.isSafeInteger(n)&&n>=1&&n<=r.entry_capacity);
 let artwork=null;try{const u=new URL(r.source_artwork_url);if(u.protocol==='https:'&&!u.username&&!u.password)artwork=u.href;}catch{}
 const status=priced&&r.state==='entry_open'&&new Date(r.drop_at)>new Date(r.now)?(r.entered<r.entry_capacity?'open':'full'):r.state==='reserved'&&new Date(r.drop_at)>new Date(r.now)?'upcoming':'closed';
 const claimsOpen=priced&&r.state==='claim_open'&&new Date(r.claim_deadline)>new Date(r.now);
 return {claimsOpen,id:r.id,roomNumber:r.room_number,albumId:r.album_id,manifestId:r.manifest_id,title:r.album_title,artist:r.artist_name,artwork,editionNumber:r.edition_number,editionQuantity:r.edition_quantity,offerQuantity:r.offer_quantity,entryCapacity:r.entry_capacity,entered:r.entered,seatSelectionReady,occupiedSeats:seatSelectionReady?occupied:[],distributionType:r.distribution_type,priceCents:priced?r.price_cents:null,pricePending:!priced,dropAt:r.drop_at,claimDeadline:r.claim_deadline,status,offers:(r.reserved_pairs??[]).map(p=>({copyNumber:p.microCopyNumber,microRarity:p.microRarity,macroRarity:p.macroRarity,macroCharacter:p.macroCharacter})),entryPriceCents:0,purchaseAuthorized:false};
}
async function tx(db,fn){
 await db.query('BEGIN');
 try{if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw fail('DATABASE_MISMATCH',503);
 await db.query("SET LOCAL lock_timeout='5s'");const out=await fn();await db.query('COMMIT');return out;}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
export async function openReservedRoom(db,id){
 if(!uuid.test(id??''))throw fail('INVALID_ROOM',400);
 return tx(db,async()=>{
  const r=await one(db,projection+' AND r.id=$1 FOR UPDATE OF r',[id]);
  if(r.id===projectRoom&&(!isFiveSeatTest(publicRoom(r))||!r.owner_slots_ready||!publicRoom(r).seatSelectionReady||
     r.album_id!=='ALBUM-BETA-share_899098'||(await testMembers(db)).length!==2))throw fail('PROJECT_GIVE_SETUP_REQUIRED',503);
  if(new Date(r.drop_at)<=new Date(r.now))throw fail('DROP_TIME_PASSED');
  if(!['reserved','entry_open'].includes(r.state))throw fail('ROOM_NOT_RESERVED');
  if(!readyPrice(r))throw fail('ROOM_PRICE_NOT_READY');
  const actual=await rows(db,'SELECT id,copy_number,root_serial,state FROM ajine_private.arena_paired_reservations WHERE room_id=$1 ORDER BY copy_number',[id]);
  if(actual.length!==r.offer_quantity||r.reserved_pairs?.length!==actual.length||!actual.every((p,i)=>p.state==='reserved'&&r.reserved_pairs[i].reservationId===p.id&&r.reserved_pairs[i].microCopyNumber===p.copy_number&&r.reserved_pairs[i].macroSerial===p.root_serial))throw fail('RESERVATION_MISMATCH');
  if(r.state==='reserved')await one(db,'UPDATE public."Arena_Rooms" SET state=\'entry_open\' WHERE id=$1 RETURNING id',[id]);
  return {roomId:id,state:'entry_open',inventoryChanged:false,purchaseAuthorized:false};
 });
}
export async function enterReservedRoom(db,id,userId,{enter=false,seatNumber,seatNumbers}={}){
 if(!uuid.test(id??'')||!owner.test(userId??'')||userId.length>128)throw fail('INVALID_ENTRY',400);
 if(seatNumber!==undefined&&(!Number.isSafeInteger(seatNumber)||seatNumber<1))throw fail('INVALID_SEAT',400);
 const batch=seatNumbers!==undefined;
 if(batch&&(!enter||seatNumber!==undefined||!Array.isArray(seatNumbers)||!seatNumbers.length||
    seatNumbers.length>(id===projectRoom?5:1)||new Set(seatNumbers).size!==seatNumbers.length||
    seatNumbers.some(n=>!Number.isSafeInteger(n)||n<1)))throw fail('INVALID_SEAT',400);
 if(batch)seatNumber=seatNumbers[0];
 return tx(db,async()=>{
  // Acquire the room lock before the occupancy snapshot so concurrent reservations
  // see committed seats, not a projection evaluated before waiting for the lock.
  await one(db,'SELECT id FROM public."Arena_Rooms" WHERE id=$1 FOR UPDATE',[id]);
  const r=await one(db,projection+' AND r.id=$1',[id]);
  const room=publicRoom(r);
  const multi=r.id===projectRoom;
  if(multi){
   const members=await testMembers(db);
   if(!isFiveSeatTest(room)||r.album_id!=='ALBUM-BETA-share_899098'||!r.owner_slots_ready||!room.seatSelectionReady||
      members.length!==2)throw fail('PROJECT_GIVE_SETUP_REQUIRED',503);
   if(!members.includes(userId))throw fail('PRIVATE_TEST_ROOM',403);
  }
  const existing=await rows(db,"SELECT id,entered_at,(to_jsonb(en)->>'seat_number')::int AS seat_number FROM ajine_private.arena_reserved_room_entries en WHERE room_id=$1 AND owner_ref=$2",[id,userId]);
  const seats=existing.map(e=>e.seat_number).sort((a,b)=>a-b);
  if(batch){
   if(!room.seatSelectionReady)throw fail('SEATS_UNAVAILABLE',503);
   if(seatNumbers.some(n=>n>room.entryCapacity))throw fail('INVALID_SEAT',400);
   const already=seatNumbers.filter(n=>seats.includes(n));
   if(already.length&&already.length!==seatNumbers.length)throw fail('SELECTION_CHANGED');
   if(!multi&&existing.length&&!already.length)throw fail('SEAT_LIMIT');
  }
  if(multi){
   const prior=existing.find(e=>e.seat_number===seatNumber);
   if(!enter||prior||seatNumber===undefined&&existing.length){
    const selected=prior??existing[0];
    return {entered:!!selected,entryId:selected?.id,seatNumber:selected?.seat_number??null,seatNumbers:seats,seatLimit:5,replayed:!!selected,room};
   }
   if(seats.length+(batch?seatNumbers.length:1)>5)throw fail('SEAT_LIMIT');
   if(seatNumber===undefined)throw fail('INVALID_SEAT',400);
  }
  if(!multi&&existing.length)return {entered:true,entryId:existing[0].id,seatNumber:existing[0].seat_number??null,replayed:true,room};
  if(!enter)return {entered:false,room};
  if(room.status!=='open')throw fail('ENTRY_CLOSED');
  if(seatNumber!==undefined&&!room.seatSelectionReady)throw fail('SEATS_UNAVAILABLE',503);
  if(r.seat_schema_ready&&!room.seatSelectionReady)throw fail('SEATS_UNAVAILABLE',503);
  if(!room.seatSelectionReady){
   const e=await one(db,'INSERT INTO ajine_private.arena_reserved_room_entries(room_id,id,owner_ref,entered_at) VALUES($1,$2,$3,clock_timestamp()) RETURNING id',[id,randomUUID(),userId]);
   return {entered:true,entryId:e.id,seatNumber:null,replayed:false,room:publicRoom({...r,entered:r.entered+1})};
  }
  const occupied=new Set(room.occupiedSeats);
  let seat=seatNumber;
  if(seat===undefined){seat=1;while(occupied.has(seat)&&seat<=r.entry_capacity)seat++;}
  if(seat>r.entry_capacity)throw fail('INVALID_SEAT',400);
  if(occupied.has(seat))throw fail('SEAT_TAKEN');
  if(multi){
   // Check every seat under the same room lock before writing any of them.
   const requested=batch?seatNumbers:[seat];
   if(requested.some(n=>occupied.has(n)))throw fail('SEAT_TAKEN');
   const added=[];
   for(const n of requested){
    const entry=await one(db,'INSERT INTO ajine_private.arena_reserved_room_entries(room_id,id,owner_ref,entered_at,seat_number,owner_slot) VALUES($1,$2,$3,clock_timestamp(),$4,$5) RETURNING id,seat_number',[id,randomUUID(),userId,n,seats.length+added.length+1]);
    if(entry.seat_number!==n)throw fail('SELECTION_CHANGED');
    added.push(entry);
   }
   return {entered:true,entryId:added[0].id,seatNumber:seat,seatNumbers:[...seats,...requested].sort((a,b)=>a-b),seatLimit:5,replayed:false,
    room:publicRoom({...r,entered:r.entered+added.length,occupied_seats:[...occupied,...requested].sort((a,b)=>a-b)})};
  }
  const e=await one(db,'INSERT INTO ajine_private.arena_reserved_room_entries(room_id,id,owner_ref,entered_at,seat_number) VALUES($1,$2,$3,clock_timestamp(),$4) RETURNING id,seat_number',[id,randomUUID(),userId,seat]);
  return {entered:true,entryId:e.id,seatNumber:e.seat_number,replayed:false,room:publicRoom({...r,entered:r.entered+1,occupied_seats:[...occupied,seat].sort((a,b)=>a-b)})};
 });
}
// Only authenticated winners with an outstanding reservation and an open
// claim window are included. Reading the inbox never claims or clears it.
export async function readReservedArenaInbox(db,userId){
 if(!owner.test(userId??'')||userId.length>128)throw fail('INVALID_ENTRY',400);
 if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw fail('DATABASE_MISMATCH',503);
 const offers=await rows(db,`SELECT r.id AS "roomId", r.room_number AS "roomNumber", a.album_id AS "albumId", a.album_title AS title,
  a.artist_name AS artist, e.edition_number AS "editionNumber", p.copy_number AS "copyNumber",
  (SELECT pair->>'microRarity' FROM jsonb_array_elements(r.reserved_pairs) pair WHERE pair->>'reservationId'=p.id::text) AS "microRarity",
  p.character_code AS "macroCharacter", p.rarity_tier AS "macroRarity",
  t.distribution_type AS "distributionType", t.price_cents AS "priceCents",
  t.claim_deadline AS "claimDeadline", p.id AS "reservationId"
 FROM ajine_private.arena_reserved_room_entries n
 JOIN ajine_private.arena_reserved_drop_awards w ON (w.room_id,w.entry_id)=(n.room_id,n.id)
 JOIN ajine_private.arena_paired_reservations p ON (p.room_id,p.id)=(w.room_id,w.reservation_id)
 JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=w.room_id
 JOIN public."Arena_Rooms" r ON r.id=t.room_id
 JOIN public."Edition_Micro" e ON e.id=t.album_edition
 JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign
 WHERE n.owner_ref=$1 AND r.state='claim_open' AND p.state='reserved'
  AND r.reservation_request->>'status'='succeeded' AND t.claim_deadline>statement_timestamp()
  AND r.price_cents=t.price_cents
  AND ((t.distribution_type='giveaway' AND t.price_cents=0) OR (t.distribution_type='purchase_offer' AND t.price_cents>0))
 ORDER BY t.claim_deadline,r.id,w.position`,[userId]);
 return {count:offers.length,offers,purchaseAuthorized:false,claimAuthorized:false};
}
async function connect(env){const {default:pg}=await import('pg');const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:15000});await db.connect();return db;}
export async function arenaReservedEntryRoute(req,res,path,json,readJson,{env=process.env,openDb=connect,verify=verifyClerkRegistrationIdentity}={}){
 const confirm=path===base+'/confirm';
 if(!confirm&&path!==base&&path!==base+'/entry'&&path!==base+'/inbox'&&path!==admin)return false;
 const isAdmin=path===admin;
 if(!isAdmin){if(req.headers.origin&&req.headers.origin!==origin){json(res,403,{ok:false});return true;}
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return true;}}
 if(env.AJINE_RESERVED_ARENA_ENTRY_ENABLED!=='true'||!env.AJINE_CAMPAIGN_DATABASE_URL){json(res,503,{ok:false,error:'ARENA_ENTRY_DISABLED'});return true;}
 let db;
 try{
  if(isAdmin){
   if(req.headers.origin||req.method!=='POST'||!auth(req.headers.authorization,env.AJINE_ARENA_ROOM_RESERVATION_TOKEN))throw fail('UNAUTHORIZED',401);
   const body=await readJson(req);db=await openDb(env);json(res,200,{ok:true,...await openReservedRoom(db,body?.roomId)});return true;
  }
  if(path===base){
   if(req.method!=='GET')throw fail('METHOD_NOT_ALLOWED',405);
   db=await openDb(env);const list=await rows(db,projection+' ORDER BY t.drop_at,r.id LIMIT 100');
   json(res,200,{ok:true,rooms:list.map(publicRoom),purchaseAuthorized:false});return true;
  }
  if(!['GET','POST'].includes(req.method))throw fail('METHOD_NOT_ALLOWED',405);
  let identity;try{identity=await verify({authorization:req.headers.authorization,issuer:env.AJINE_CUSTOMER_CLERK_ISSUER,audience:env.CLERK_JWT_AUDIENCE});}catch{throw fail('SIGN_IN_REQUIRED',401);}
  if(!identity?.verified)throw fail('SIGN_IN_REQUIRED',401);
  if(path===base+'/inbox'){
   if(req.method!=='GET')throw fail('METHOD_NOT_ALLOWED',405);
   res.setHeader('Cache-Control','private, no-store');
   db=await openDb(env);json(res,200,{ok:true,...await readReservedArenaInbox(db,identity.userId)});return true;
  }
  const body=req.method==='POST'?await readJson(req):null;
  if(confirm&&(req.method!=='POST'||!Array.isArray(body?.seatNumbers)||body.seatNumber!==undefined))throw fail('INVALID_SEAT',400);
  const id=req.method==='POST'?body?.roomId:new URL(req.url,'http://localhost').searchParams.get('roomId');
  db=await openDb(env);json(res,200,{ok:true,...await enterReservedRoom(db,id,identity.userId,{enter:req.method==='POST',seatNumber:body?.seatNumber,seatNumbers:confirm?body.seatNumbers:undefined}),purchaseAuthorized:false});
 }catch(e){const safe=/^[A-Z_]{3,60}$/.test(e.message)?e.message:'ARENA_ENTRY_UNAVAILABLE';json(res,e.http??503,{ok:false,error:safe});}
 finally{if(db)await db.end().catch(()=>{});}
 return true;
}
