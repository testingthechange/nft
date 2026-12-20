import {timingSafeEqual} from 'node:crypto';
import {runArenaRoomReservation} from './arenaPairedJournalWriter.mjs';
import {planArenaRoomOfferLines} from './arenaRoomReservationPolicy.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const actionPath='/api/admin/arena-room-reservation';
const enabled=env=>env.AJINE_ARENA_ROOM_RESERVATION_ENABLED==='true'&&typeof env.AJINE_ARENA_ROOM_RESERVATION_TOKEN==='string'&&env.AJINE_ARENA_ROOM_RESERVATION_TOKEN.length>=32&&!!env.AJINE_CAMPAIGN_DATABASE_URL;
const authorized=(header,token)=>{
 const a=Buffer.from(String(header??'')),b=Buffer.from('Bearer '+token);
 return a.length===b.length&&timingSafeEqual(a,b);
};
const code=e=>/^(ARENA_|MICRO_SELECTION_|MACRO_)[A-Z0-9_]{3,90}$/.test(e?.message??'')?e.message:'ARENA_RESERVATION_FAILED';
const read=async(db,q,p=[]) => (await db.query(q,p)).rows;
const row=async(db,q,p=[])=>{const rows=await read(db,q,p);if(rows.length!==1)throw Error('ARENA_ROOM_NOT_FOUND');return rows[0];};
const transaction=async(db,fn)=>{
 await db.query('BEGIN');
 try{
  if((await row(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  await db.query("SET LOCAL lock_timeout='5s'");
  const result=await fn();await db.query('COMMIT');return result;
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
};
const setRequest=async(db,id,status,prior,error=null)=>{
 const request={status,requestedAt:prior?.requestedAt??new Date().toISOString(),updatedAt:new Date().toISOString(),...(error?{error}:{} )};
 await db.query("SELECT set_config('ajine.arena_room_request','yes',true)");
 const saved=await row(db,'UPDATE public."Arena_Rooms" SET reservation_request=$2::jsonb WHERE id=$1 RETURNING reservation_request',[id,JSON.stringify(request)]);
 if(saved.reservation_request?.status!==status)throw Error('ARENA_ROOM_REQUEST_READBACK');
 return saved.reservation_request;
};
export async function queueArenaRoomReservation(db,id){
 if(!uuid.test(id??''))throw Error('ARENA_ROOM_ID_INVALID');
 return transaction(db,async()=>{
  const r=await row(db,'SELECT * FROM public."Arena_Rooms" WHERE id=$1 FOR UPDATE',[id]);
  if(r.state==='reserved')return {roomId:id,status:'succeeded',roomOpened:false,replayed:true};
  if(r.state!=='draft'||r.reserved_pairs!==null)throw Error('ARENA_ROOM_DRAFT_REQUIRED');
  if(['pending','running'].includes(r.reservation_request?.status))return {roomId:id,status:r.reservation_request.status,roomOpened:false,replayed:true};
  const now=Date.now(),drop=Date.parse(r.drop_at),deadline=Date.parse(r.claim_deadline);
  if(!Number.isSafeInteger(r.entry_capacity)||r.entry_capacity<1||!Number.isFinite(drop)||drop<=now||!Number.isFinite(deadline)||deadline<=drop)throw Error('ARENA_ROOM_DRAFT_TERMS_INVALID');
  planArenaRoomOfferLines({offerQuantity:r.offer_quantity,offerLines:r.offer_lines,distributionType:r.distribution_type,priceCents:r.price_cents,microSelection:r.micro_selection,macroSelection:r.macro_selection});
  await setRequest(db,id,'pending',null);
  return {roomId:id,status:'pending',roomOpened:false,replayed:false};
 });
}
// Session lock ensures only one worker processes requests, including across
// deploys. A crashed worker leaves a running request which is safely replayed.
export async function processNextArenaReservation(db,{reserve=runArenaRoomReservation}={}){
 if((await row(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const lock=await row(db,"SELECT pg_try_advisory_lock(hashtext('arena-room-reservation-worker')) AS locked");
 if(!lock.locked)return null;
 try{
  const job=await transaction(db,async()=>{
   const rows=await read(db,`SELECT id,reservation_request FROM public."Arena_Rooms" WHERE reservation_request->>'status' IN ('pending','running') ORDER BY reservation_request->>'requestedAt',id LIMIT 1 FOR UPDATE SKIP LOCKED`);
   if(!rows.length)return null;
   const r=rows[0];await setRequest(db,r.id,'running',r.reservation_request);return r;
  });
  if(!job)return null;
  let result;
  try{result=await reserve(db,{roomId:job.id});}
  catch(e){
   await transaction(db,()=>setRequest(db,job.id,'failed',job.reservation_request,code(e)));
   return {roomId:job.id,status:'failed',roomOpened:false};
  }
  // If this write fails, leave running rather than mark a committed reservation
  // failed. The next worker pass replays the already-reserved receipt.
  await transaction(db,()=>setRequest(db,job.id,'succeeded',job.reservation_request));
  return {roomId:job.id,status:'succeeded',quantity:result.quantity,roomOpened:false};
 }finally{await db.query("SELECT pg_advisory_unlock(hashtext('arena-room-reservation-worker'))").catch(()=>{});}
}
async function connect(env){
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:60000});
 await db.connect();return db;
}
export async function arenaRoomReservationActionRoute(req,res,path,json,readJson,{env=process.env,openDb=connect,queue=queueArenaRoomReservation}={}){
 if(path!==actionPath)return false;
 if(!['POST','GET'].includes(req.method)){json(res,405,{error:'method_not_allowed'});return true;}
 if(!enabled(env)){json(res,503,{error:'arena_reservation_disabled'});return true;}
 if(!authorized(req.headers.authorization,env.AJINE_ARENA_ROOM_RESERVATION_TOKEN)){json(res,401,{error:'unauthorized'});return true;}
 let db;
 try{
  if(req.method==='GET'){
   db=await openDb(env);
   const v=await row(db,`SELECT current_database() AS name,EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='Arena_Rooms' AND column_name='reservation_request') AS installed`);
   if(v.name!=='ajine_nft_postgres'||!v.installed){json(res,503,{error:'schema_not_ready'});return true;}
   json(res,200,{ready:true,roomOpened:false,inventoryChanged:false});return true;
  }
  const body=await readJson(req);
  if(!body||body.collection!=='Arena_Rooms'||!Array.isArray(body.keys)||body.keys.length!==1||typeof body.keys[0]!=='string'||!uuid.test(body.keys[0])){json(res,400,{error:'single_room_required'});return true;}
  db=await openDb(env);
  const result=await queue(db,body.keys[0]);
  json(res,202,result);
 }catch(e){json(res,e.http??(code(e)==='ARENA_RESERVATION_FAILED'?503:409),{error:code(e)});}
 finally{if(db)await db.end().catch(()=>{});}
 return true;
}
export function startArenaRoomReservationWorker({env=process.env,openDb=connect,processJob=processNextArenaReservation,interval=5000}={}){
 if(!enabled(env))return null;
 let busy=false;
 const tick=async()=>{
  if(busy)return;
  busy=true;let db;
  try{db=await openDb(env);await processJob(db);}
  catch(e){console.warn('ARENA_RESERVATION_WORKER_HELD',code(e));}
  finally{if(db)await db.end().catch(()=>{});busy=false;}
 };
 const timer=setInterval(tick,interval);timer.unref();void tick();return timer;
}
