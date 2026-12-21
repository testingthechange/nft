import {runReservedArenaDrop} from './arenaPairedJournalWriter.mjs';

const enabled=env=>env.AJINE_RESERVED_ARENA_DROP_ENABLED==='true'&&env.AJINE_RESERVED_ARENA_ENTRY_ENABLED==='true'&&!!env.AJINE_CAMPAIGN_DATABASE_URL;
const safe=e=>/^ARENA_[A-Z0-9_]{3,80}$/.test(e?.message??'')?e.message:'ARENA_DROP_WORKER_FAILED';
import {readDueReservedRooms} from './arenaReservedDropDue.mjs';
export async function processDueReservedRooms(db,{runDrop=runReservedArenaDrop,onError=()=>{},fullGiveaway=false}={}){
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const {rows}=await db.query("SELECT pg_try_advisory_lock(hashtext('arena-reserved-drop-worker')) AS locked");
 if(!rows[0]?.locked)return {busy:true,processed:[]};
 try{
  const due=await readDueReservedRooms(db,{fullGiveaway});
  const processed=[],failed=[];
  for(const roomId of due){
   try{
    const r=await runDrop(db,{roomId,fullGiveaway});
    processed.push({roomId,winners:r.winners,released:r.released,replayed:r.replayed,newInventorySelections:r.newInventorySelections});
   }catch(e){failed.push({roomId,error:safe(e)});onError(roomId,safe(e));}
  }
  const expired=(await db.query(`SELECT count(*)::int AS n FROM public."Arena_Rooms" r
   JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=r.id
   WHERE r.state='entry_open' AND r.reservation_request->>'status'='succeeded' AND t.claim_deadline<=statement_timestamp()`)).rows[0]?.n;
  return {busy:false,processed,failed,expiredHeld:expired};
 }finally{await db.query("SELECT pg_advisory_unlock(hashtext('arena-reserved-drop-worker'))").catch(()=>{});}
}
async function connect(env){
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:60000});
 await db.connect();return db;
}
export function startReservedArenaDropWorker({env=process.env,openDb=connect,processDue=processDueReservedRooms,interval=5000}={}){
 if(!enabled(env))return null;
 let busy=false,lastWarning='';
 const tick=async()=>{
  if(busy)return;
  busy=true;let db;
  try{
   db=await openDb(env);
   const r=await processDue(db,{fullGiveaway:env.AJINE_BETA_GIVEAWAY_FULL_DROP_ENABLED==='true'});
   for(const p of r.processed??[])if(!p.replayed)console.info('ARENA_RESERVED_DROP_COMPLETE',JSON.stringify(p));
   const warning=JSON.stringify({failed:r.failed??[],expiredHeld:r.expiredHeld??0});
   if(warning!==lastWarning&&((r.failed?.length??0)>0||r.expiredHeld>0))console.warn('ARENA_RESERVED_DROP_HELD',warning);
   lastWarning=warning;
  }catch(e){const warning=safe(e);if(warning!==lastWarning)console.warn('ARENA_RESERVED_DROP_HELD',warning);lastWarning=warning;}
  finally{if(db)await db.end().catch(()=>{});busy=false;}
 };
 const timer=setInterval(tick,interval);timer.unref();void tick();return timer;
}
