import pg from 'pg';
import {enqueueMacroMintHandoff} from './macroMintHandoff.mjs';
import {executeArenaMint} from './albumArenaMintExecution.mjs';
import {arenaMintFailureCode} from './arenaMintReconciliation.mjs';
import {postReconciledArenaMicroRoom} from './arenaMacroPoHandoff.mjs';
export function startAlbumArenaMintWorker(env=process.env){
 if(env.AJINE_ALBUM_ARENA_MINT_ENABLED!=='true'||!/^share_[0-9]+$/.test(env.AJINE_ALBUM_ARENA_MINT_SHARE??'')||env.AJINE_BETA_MINT_ENDPOINT_ENABLED!=='true'||env.AJINE_AMOY_MINT_ENABLED!=='true'||env.AJINE_BETA_MINT_DELIVERY_READY!=='true'||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL||!env.AJINE_CAMPAIGN_DATABASE_URL)return;
 let busy=false,microPosted=false;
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
 // Keep the existing Micro ledger writer, and only invoke it for the
 // expressly configured new PO campaign after commercial registration completes.
 if(!microPosted&&env.AJINE_ARENA_MACRO_PO_SHARE===env.AJINE_ALBUM_ARENA_MINT_SHARE){
  await postReconciledArenaMicroRoom(db,source,'ALBUM-BETA-'+env.AJINE_ALBUM_ARENA_MINT_SHARE,{env});
  microPosted=true;
 }
 await source.query('BEGIN READ ONLY');
 if((await source.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('COMMERCIAL_DB_MISMATCH');
 const modern=env.AJINE_ARENA_MACRO_PO_SHARE===env.AJINE_ALBUM_ARENA_MINT_SHARE;
 const {rows}=await source.query("SELECT id::text AS id FROM public.ajine_sandbox_registrations WHERE share_id=$1 AND arena_slot_number>0 AND arena_gathering_inspected_at IS NOT NULL ORDER BY id"+(modern?' LIMIT 100000':' LIMIT 3'),[env.AJINE_ALBUM_ARENA_MINT_SHARE]);
 await source.query('ROLLBACK');
 // For modern rooms, skip every previously attempted ID, not just the first
 // three. Reconciliation-required attempts never remint.
 const attempted=modern?new Set((await db.query('SELECT registration_id FROM ajine_private.album_arena_mint_attempts WHERE album_id=$1',['ALBUM-BETA-'+env.AJINE_ALBUM_ARENA_MINT_SHARE])).rows.map(r=>String(r.registration_id))):null;
 for(const row of rows){
 if(attempted?.has(row.id))continue;
 const existing=await db.query('SELECT status FROM ajine_private.album_arena_mint_attempts WHERE registration_id=$1',[row.id]);
 if(existing.rows.length){
  if(existing.rows[0].status==='stored' && env.AJINE_MACRO_MINT_HANDOFF_ENABLED==='true'){
   const confirmed=await db.query('SELECT album_id,copy_number FROM ajine_private.album_arena_mint_attempts WHERE registration_id=$1 AND status=$2',[row.id,'stored']);
   if(confirmed.rows.length===1){
    try{await enqueueMacroMintHandoff(db,{registrationId:row.id,albumId:confirmed.rows[0].album_id,copyNumber:confirmed.rows[0].copy_number,purchaseMode:'arena',env});}
    catch(error){console.warn('MACRO_HANDOFF_HELD',String(error?.message??'UNCLASSIFIED'));}
   }
  }
  continue;
 }
 const result=await executeArenaMint(db,{registrationId:row.id,env});
 if(result.status==='stored' && env.AJINE_MACRO_MINT_HANDOFF_ENABLED==='true'){
  const confirmed=await db.query('SELECT album_id,copy_number FROM ajine_private.album_arena_mint_attempts WHERE registration_id=$1 AND status=$2',[row.id,'stored']);
  if(confirmed.rows.length===1){
   try{await enqueueMacroMintHandoff(db,{registrationId:row.id,albumId:confirmed.rows[0].album_id,copyNumber:confirmed.rows[0].copy_number,purchaseMode:'arena',env});}
   catch(error){console.warn('MACRO_HANDOFF_HELD',String(error?.message??'UNCLASSIFIED'));}
  }
 }
 console.info('ALBUM_ARENA_MINT',JSON.stringify({registrationId:row.id,status:result.status}));
 break;
 }
 }catch(error){console.warn('ALBUM_ARENA_MINT_WORKER_HELD',JSON.stringify({code:arenaMintFailureCode(error)}));}
 finally{if(source)await source.end().catch(()=>{});if(db)await db.end().catch(()=>{});busy=false;}
 }
 void tick();
 const timer=setInterval(()=>void tick(),15000);timer.unref();
 return ()=>clearInterval(timer);
}

