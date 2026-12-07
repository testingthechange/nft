import pg from "pg";
import assert from "node:assert/strict";
import {randomInt} from "node:crypto";
import {writeAlbumArenaClosure} from "../server/albumArenaClosureWriter.mjs";
const connectionString=process.env.AJINE_ALBUM_ARENA_DATABASE_URL;
if(!connectionString)throw Error("NFT_DATABASE_REQUIRED");
const db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:15000});
await db.connect();
try{
 const {rows:[identity]}=await db.query(`SELECT to_regclass('public."AJINE_Album_Campaigns"') IS NOT NULL AS nft, to_regclass('public.ajine_album_arena_ledger') IS NULL AS not_commercial`);
 assert.equal(identity.nft,true);assert.equal(identity.not_commercial,true);
 await db.query("BEGIN");
 const albumId="ALBUM-BETA-share_"+randomInt(100000000,999999999),manifestId="rollback-test-"+albumId;
 await db.query(`INSERT INTO public."AJINE_Album_Campaigns"(campaign_name,album_id,manifest_id,status,prepaid_price_cents,initial_pool_size,current_pool_size,campaign_ceiling,expansion_increment,first_copy_number,last_copy_number,edition_locked,expansion_enabled,release_mode,schedule_hold) VALUES('Rollback test',$1,$2,'published',5000,5,5,5,5,1,5,false,true,'manual',true)`,[albumId,manifestId]);
 // Keep the real writer's SQL inside the outer rollback transaction.
 const clientFactory=()=>({connect:async()=>{},end:async()=>{},query:async(sql,args)=>{
 if(sql==="BEGIN")return db.query("SAVEPOINT closure_test");
 if(sql==="COMMIT")return db.query("RELEASE SAVEPOINT closure_test");
 if(sql==="ROLLBACK")return db.query("ROLLBACK TO SAVEPOINT closure_test");
 return db.query(sql,args);
 }});
 const packet={type:"album_arena.sold_out.v1",albumId,manifestId,paidCount:5,finalCeiling:5,soldOut:true};
 await assert.rejects(writeAlbumArenaClosure({...packet,paidCount:4},{connectionString,clientFactory}),/INVALID_CLOSURE/);
 const first=await writeAlbumArenaClosure(packet,{connectionString,clientFactory});
 assert.equal(first.accepted,true);assert.equal(first.alreadyLocked,false);
 const replay=await writeAlbumArenaClosure(packet,{connectionString,clientFactory});
 assert.equal(replay.alreadyLocked,true);
 const {rows:[state]}=await db.query('SELECT edition_locked,expansion_enabled,last_copy_number,status,schedule_hold FROM public."AJINE_Album_Campaigns" WHERE album_id=$1',[albumId]);
 assert.deepEqual(state,{edition_locked:true,expansion_enabled:false,last_copy_number:5,status:"published",schedule_hold:true});
 await db.query("ROLLBACK");
 console.info("ALBUM_ARENA_NFT_DB_TEST",JSON.stringify({identity:true,invalidRejected:true,locked:true,expansionDisabled:true,replay:true,schedulePreserved:true,rolledBack:true}));
}catch(e){await db.query("ROLLBACK").catch(()=>{});throw e;}finally{await db.end();}
