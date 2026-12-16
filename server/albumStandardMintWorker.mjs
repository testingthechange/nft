import {runStandardPremintPipeline,receiveStandardRegistration} from './standardPremintPipeline.mjs';
import pg from 'pg';
import {gatherTestStandardPackage} from './gatherTestStandardPackage.mjs';
import {enqueueMacroMintHandoff} from './macroMintHandoff.mjs';
import {executeStandardMint} from './albumStandardMintExecution.mjs';
export function startAlbumStandardMintWorker(env=process.env){
 const ping=env.AJINE_STANDARD_GATHERING_PING==='true';
 const premint=!ping&&env.AJINE_STANDARD_PREMINT_ENABLED==='true'&&env.AJINE_STANDARD_PREMINT_REGISTRATION_ID?.match(/^[1-9][0-9]*$/)&&BigInt(env.AJINE_STANDARD_PREMINT_REGISTRATION_ID)>34n&&env.AJINE_ALBUM_STANDARD_MINT_ENABLED==='false'&&env.AJINE_AMOY_MINT_ENABLED==='false'&&env.AJINE_BETA_MINT_ENDPOINT_ENABLED==='false'&&env.AJINE_ALBUM_ARENA_MINT_ENABLED==='false';
 if(!/^[1-9][0-9]*$/.test(env.AJINE_ALBUM_STANDARD_MINT_MIN_REGISTRATION_ID??'')||BigInt(env.AJINE_ALBUM_STANDARD_MINT_MIN_REGISTRATION_ID)<33n||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL||!env.AJINE_CAMPAIGN_DATABASE_URL)return;
 if(ping){
  if(env.AJINE_AMOY_MINT_ENABLED!=='false'||env.AJINE_BETA_MINT_ENDPOINT_ENABLED!=='false'||env.AJINE_ALBUM_STANDARD_MINT_ENABLED!=='false'||env.AJINE_ALBUM_ARENA_MINT_ENABLED!=='false'||! /^[1-9][0-9]*$/.test(env.AJINE_STANDARD_GATHERING_PING_REGISTRATION_ID??''))return;
 }
 /* Standard mint activation requires all four switches. */
 if(!ping && !premint && (env.AJINE_ALBUM_STANDARD_MINT_ENABLED!=='true'||env.AJINE_BETA_MINT_ENDPOINT_ENABLED!=='true'||env.AJINE_AMOY_MINT_ENABLED!=='true'||env.AJINE_BETA_MINT_DELIVERY_READY!=='true'))return;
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
 const {rows}=await source.query("SELECT r.id::text AS id, (to_jsonb(r)->>'micro_edition_snapshot' IS NOT NULL) AS edition_v2 FROM public.ajine_sandbox_registrations r WHERE r.id >= $1 AND r.arena_slot_number=0 AND (SELECT p.release_type FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1)='standard' ORDER BY r.id",[env.AJINE_ALBUM_STANDARD_MINT_MIN_REGISTRATION_ID]);
 await source.query('ROLLBACK');
 // A V2 registration never enters a test ping, development premint or
 // legacy post-mint handoff, even if a legacy switch is accidentally enabled.
 const eligible=rows.filter(row=>row.edition_v2?(!ping&&!premint&&env.AJINE_STANDARD_PERMANENT_METADATA_ENABLED==='true'):true);
 if(!ping&&!premint&&env.AJINE_STANDARD_PERMANENT_METADATA_ENABLED==='true'){
  for(const row of eligible){
   try{
    const received=await receiveStandardRegistration(db,{registrationId:row.id,env});
    console.info('STANDARD_REGISTRATION_RECEIVED',JSON.stringify({registrationId:received.record.registration_id,copyNumber:received.record.album_copy_number}));
   }catch(error){console.warn('STANDARD_REGISTRATION_HELD',JSON.stringify({registrationId:row.id,code:/^[A-Z][A-Z0-9_]{2,100}$/.test(String(error?.message))?error.message:'UNCLASSIFIED'}));}
  }
 }
 for(const row of eligible){
 if(env.AJINE_STANDARD_GATHERING_PING==='true'&&row.id!==env.AJINE_STANDARD_GATHERING_PING_REGISTRATION_ID)continue;
 if(premint){
  if(row.id!==env.AJINE_STANDARD_PREMINT_REGISTRATION_ID)continue;
  const result=await runStandardPremintPipeline(db,{registrationId:row.id,env});
  console.info('STANDARD_PREMINT',JSON.stringify({registrationId:row.id,registryVerified:result.registryVerified,mintAuthorized:false}));
  break;
 }
 const existing=await db.query('SELECT status FROM ajine_private.album_arena_mint_attempts WHERE registration_id=$1',[row.id]);
 if(existing.rows.length){
  if(env.AJINE_STANDARD_GATHERING_PING==='true')continue;
  if(existing.rows[0].status==='stored' && !row.edition_v2 && env.AJINE_STANDARD_PERMANENT_METADATA_ENABLED!=='true' && env.AJINE_MACRO_MINT_HANDOFF_ENABLED==='true'){
   const confirmed=await db.query('SELECT album_id,copy_number FROM ajine_private.album_arena_mint_attempts WHERE registration_id=$1 AND status=$2',[row.id,'stored']);
   if(confirmed.rows.length===1){
    try{await enqueueMacroMintHandoff(db,{registrationId:row.id,albumId:confirmed.rows[0].album_id,copyNumber:confirmed.rows[0].copy_number,purchaseMode:'standard',env});}
    catch(error){console.warn('MACRO_HANDOFF_HELD',String(error?.message??'UNCLASSIFIED'));}
   }
  }
  continue;
 }
 if(env.AJINE_STANDARD_GATHERING_PING==='true'){
  if(row.id!==env.AJINE_STANDARD_GATHERING_PING_REGISTRATION_ID)continue;
  const receipt=await db.query('SELECT registration_id FROM ajine_private.standard_gathering_ping_receipts WHERE registration_id=$1',[row.id]);
  if(receipt.rows.length)break;
  const preview=await gatherTestStandardPackage(row.id,{env});
  if(preview.fullNftPackageVerified!==true||preview.testOnly!==true||preview.mintAuthorized!==false||preview.nftPushed!==false||preview.inventoryChanged!==false||preview.registrationId!==row.id)throw Error('PING_PACKAGE_NOT_VERIFIED');
  await db.query("INSERT INTO ajine_private.standard_gathering_ping_receipts(registration_id,copy_number,assignment_ref) VALUES ($1,$2,$3) ON CONFLICT (registration_id) DO NOTHING",[row.id,preview.copyNumber,preview.serial]);
  console.info('STANDARD_GATHERING_PING',JSON.stringify({registrationId:row.id,copyNumber:preview.copyNumber,assignmentRef:preview.serial,packagePreviewReady:true,testOnly:true,mintAuthorized:false,nftPushed:false}));
  break;
 }
 if(env.AJINE_STANDARD_PERMANENT_METADATA_ENABLED==='true'){
  try{
   const assembly=await runStandardPremintPipeline(db,{registrationId:row.id,env});
   if(assembly.registryVerified!==true||assembly.registrationId!==row.id)throw Error('STANDARD_ASSEMBLY_READBACK_REQUIRED');
   console.info('STANDARD_ASSEMBLY_VERIFIED',JSON.stringify({registrationId:row.id}));
  }catch(error){
   const code=String(error?.message??'');
   console.warn('STANDARD_ASSEMBLY_HELD',JSON.stringify({registrationId:row.id,code:/^[A-Z][A-Z0-9_]{2,100}$/.test(code)?code:'UNCLASSIFIED'}));
   if(code==='STANDARD_EXISTING_ASSIGNMENT_RECONCILIATION_REQUIRED')continue;
   throw error;
  }
 }
 const result=await executeStandardMint(db,{registrationId:row.id,env});
 if(result.status==='stored' && !row.edition_v2 && env.AJINE_STANDARD_PERMANENT_METADATA_ENABLED!=='true' && env.AJINE_MACRO_MINT_HANDOFF_ENABLED==='true'){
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
