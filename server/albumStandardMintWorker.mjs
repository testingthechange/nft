import pg from 'pg';
import {enqueueMacroMintHandoff} from './macroMintHandoff.mjs';
import {executeStandardMint} from './albumStandardMintExecution.mjs';
export function startAlbumStandardMintWorker(env=process.env){
 if(env.AJINE_ALBUM_STANDARD_MINT_ENABLED!=='true'||! /^[1-9][0-9]*$/.test(env.AJINE_ALBUM_STANDARD_MINT_MIN_REGISTRATION_ID??'')||BigInt(env.AJINE_ALBUM_STANDARD_MINT_MIN_REGISTRATION_ID)<33n||env.AJINE_BETA_MINT_ENDPOINT_ENABLED!=='true'||env.AJINE_AMOY_MINT_ENABLED!=='true'||env.AJINE_BETA_MINT_DELIVERY_READY!=='true'||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL||!env.AJINE_CAMPAIGN_DATABASE_URL)return;
 let busy=false;
 async function tick(){
 if(busy)return;
 busy=true;
 let db,source;
 try{
 db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:15000});
 await db.connect();
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 if(!(await db.query('SELECT pg_try_advisory_lock(183725,330) AS acquired')).rows[0]?.acquired)return;
 source=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:15000});
 await source.connect();
 await source.query('BEGIN READ ONLY');
 if((await source.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('COMMERCIAL_DB_MISMATCH');
 const {rows}=await source.query("SELECT r.id::text AS id FROM public.ajine_sandbox_registrations r WHERE r.id >= $1 AND r.arena_slot_number=0 AND (SELECT p.release_type FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1)='standard' ORDER BY r.id",[env.AJINE_ALBUM_STANDARD_MINT_MIN_REGISTRATION_ID]);
 await source.query('ROLLBACK');
 for(const row of rows){
 const existing=await db.query('SELECT status FROM ajine_private.album_arena_mint_attempts WHERE registration_id=$1',[row.id]);
 if(existing.rows.length){
  if(existing.rows[0].status==='stored' && env.AJINE_MACRO_MINT_HANDOFF_ENABLED==='true'){
   const confirmed=await db.query('SELECT album_id,copy_number FROM ajine_private.album_arena_mint_attempts WHERE registration_id=$1 AND status=$2',[row.id,'stored']);
   if(confirmed.rows.length===1){
    try{await enqueueMacroMintHandoff(db,{registrationId:row.id,albumId:confirmed.rows[0].album_id,copyNumber:confirmed.rows[0].copy_number,purchaseMode:'standard',env});}
    catch(error){console.warn('MACRO_HANDOFF_HELD',String(error?.message??'UNCLASSIFIED'));}
   }
  }
  continue;
 }
 const result=await executeStandardMint(db,{registrationId:row.id,env});
 if(result.status==='stored' && env.AJINE_MACRO_MINT_HANDOFF_ENABLED==='true'){
  const confirmed=await db.query('SELECT album_id,copy_number FROM ajine_private.album_arena_mint_attempts WHERE registration_id=$1 AND status=$2',[row.id,'stored']);
  if(confirmed.rows.length===1){
   try{await enqueueMacroMintHandoff(db,{registrationId:row.id,albumId:confirmed.rows[0].album_id,copyNumber:confirmed.rows[0].copy_number,purchaseMode:'standard',env});}
   catch(error){console.warn('MACRO_HANDOFF_HELD',String(error?.message??'UNCLASSIFIED'));}
  }
 }
 console.info('ALBUM_STANDARD_MINT',JSON.stringify({registrationId:row.id,status:result.status}));
 break;
 }
 }catch(error){const reason=String(error?.message??'');const code=/^[A-Z][A-Z0-9_]{2,100}$/.test(reason)?reason:(/^[0-9A-Z]{5}$/.test(String(error?.code??''))?String(error.code):'UNCLASSIFIED');console.warn('ALBUM_STANDARD_MINT_WORKER_HELD',JSON.stringify({code}));}
 finally{if(source)await source.end().catch(()=>{});if(db)await db.end().catch(()=>{});busy=false;}
 }
 void tick();
 const timer=setInterval(()=>void tick(),15000);timer.unref();
 return ()=>clearInterval(timer);
}
