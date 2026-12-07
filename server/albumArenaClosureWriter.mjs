import pg from "pg";
import {albumArenaClosurePolicy} from "./albumArenaClosurePolicy.mjs";
// Dedicated database credential; never fall back to the Jingle database credential.
export async function writeAlbumArenaClosure(packet,{connectionString=process.env.AJINE_ALBUM_ARENA_DATABASE_URL,clientFactory=options=>new pg.Client(options)}={}){
 if(!connectionString)throw Error("ALBUM_ARENA_DB_REQUIRED");
 if(!packet||typeof packet.albumId!=="string"||!/^ALBUM-BETA-share_[0-9]+$/.test(packet.albumId))throw Error("INVALID_CLOSURE");
 const db=clientFactory({connectionString,connectionTimeoutMillis:5000});
 await db.connect();
 try{
  await db.query("BEGIN");
  const {rows}=await db.query('SELECT album_id,manifest_id,status,campaign_ceiling,current_pool_size,first_copy_number,last_copy_number,edition_locked,expansion_enabled FROM public."AJINE_Album_Campaigns" WHERE album_id=$1 FOR UPDATE',[packet.albumId]);
  if(rows.length!==1)throw Error("CAMPAIGN_UNVERIFIED");
  const c=rows[0];
  const result=albumArenaClosurePolicy(packet,c);
  if(!result.accepted)throw Error(result.reason);
  if(!result.alreadyLocked){
   const updated=await db.query('UPDATE public."AJINE_Album_Campaigns" SET edition_locked=true,expansion_enabled=false,last_copy_number=$2 WHERE album_id=$1 AND edition_locked=false RETURNING album_id',[packet.albumId,packet.finalCeiling]);
   if(updated.rowCount!==1)throw Error("CLOSURE_WRITE_CONFLICT");
  }
  await db.query("COMMIT");
  return {accepted:true,albumId:packet.albumId,manifestId:packet.manifestId,finalCeiling:packet.finalCeiling,alreadyLocked:result.alreadyLocked};
 }catch(e){await db.query("ROLLBACK");throw e;}finally{await db.end();}
}
