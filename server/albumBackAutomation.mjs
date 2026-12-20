import pg from 'pg';
import {prepareArenaEditionGathering} from './arenaEditionAssembly.mjs';
import {postMicroStandard,readPostedMicroEdition,microAlbumBackRule,arenaMicroAlbumBackRule,microEditionLabel} from './microEditionV2.mjs';
import {readVerifiedBetaRegistration} from './pipeline1BetaNftRegistrationEvidence.mjs';
import {gatherAlbumBackPreview} from './albumBackPreview.mjs';
import {storeAlbumBack} from './albumBackRegistry.mjs';
import {buildAlbumBackReturn,deliverAlbumBackReturn} from './albumBackReturn.mjs';
async function readDirectus(collection,params,token){
 const url=new URL('https://directus-on-nft.onrender.com/items/'+collection);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
 const res=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw Error('ARTWORK_DIRECTUS_HTTP_'+res.status);
 const rows=(await res.json()).data;
 if(!Array.isArray(rows))throw Error('ARTWORK_DIRECTUS_INVALID');
 return rows;
}
const inFlight=new Map();
export function queueAlbumBackRegistration(registrationId,options={}){
 if(inFlight.has(registrationId))return inFlight.get(registrationId);
 if(inFlight.size>=10)return Promise.reject(Error('ARTWORK_WORKER_BUSY'));
 const task=processAlbumBackRegistration(registrationId,options).finally(()=>inFlight.delete(registrationId));
 inFlight.set(registrationId,task);return task;
}
export async function processAlbumBackRegistration(registrationId,{env=process.env,verify=readVerifiedBetaRegistration,read=readDirectus,gather=gatherAlbumBackPreview,store=storeAlbumBack,deliver=deliverAlbumBackReturn,postStandard=postMicroStandard,readPosted=readPostedMicroEdition}={}){
 const token=env.AJINE_DIRECTUS_ADMIN_TOKEN;
 if(!token)throw Error('ARTWORK_TOKEN_REQUIRED');
 const e=await verify({registrationId,env});
 if(e.verified!==true||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||e.source!=='commercial-postgres-readback'||e.registrationId!==registrationId)throw Error('ARTWORK_EVIDENCE_UNVERIFIED');
 const arenaGathering=e.arena?await prepareArenaEditionGathering(e,{env,readPosted}):null;
 const edition=arenaGathering?arenaGathering.edition:await postStandard(e,{env});
 if(e.arena&&!edition)throw Error('ARENA_EDITION_ACCOUNTING_REQUIRED');
 const rows=await read('Album_Back_Registry',{'filter[registration_id][_eq]':registrationId,limit:'2'},token);
 if(rows.length>1)throw Error('ARTWORK_REGISTRY_AMBIGUOUS');
 let row=rows[0];
 if(!row){
 let rules;
 if(e.arena){const configured=await read('Album_Edition_Rules',{'filter[album_id][_eq]':e.albumId,'filter[enabled][_eq]':'true',limit:'100'},token);rules=[arenaMicroAlbumBackRule(e,edition,configured)];}
 else rules=edition?[microAlbumBackRule(e,edition)]:await read('Album_Edition_Rules',{'filter[album_id][_eq]':e.albumId,'filter[enabled][_eq]':'true',limit:'100'},token);
 // Temporary, explicitly scoped Standard test copy; configured rules always win.
 if(!edition&&!rules.length&&e.albumId==='ALBUM-BETA-share_124378'&&e.registrationId==='33'&&e.copyNumber==='COPY-BETA-1'){
 rules=[{album_id:e.albumId,enabled:true,rules_version:'standard-test-preview-v1',edition:'Edition I',rarity:'Common',background_color_name:'Light Grey',background_color_hex:'#E5E7EB',text_color_hex:'#222222',start_copy:1,end_copy:1,design_template:'beta-back-v1'}];
 }
 if(!rules.length||rules.length>=100||rules.some(r=>r.campaign_id))throw Error('ARTWORK_RULES_UNAVAILABLE');
 const verifiedRegistration=arenaGathering?.verifiedRegistration??{verified:true,...(edition?{microEdition:edition}:{}),record:{registration_id:e.registrationId,album_id:e.albumId,album_copy_number:e.copyNumber}};
 const preview=await gather({verifiedRegistration},{rules});
 if((e.arena||edition?.reservedManifestId)&&preview.record?.manifest_id!==(e.arena?.manifestId??edition.reservedManifestId))throw Error('ARENA_ALBUM_BACK_MANIFEST_MISMATCH');
 row=(await store({verifiedRegistration,preview},{token})).record;
 }
 if(row.registration_id!==e.registrationId||row.album_id!==e.albumId||row.copy_number!==e.copyNumber)throw Error('ARTWORK_IDENTITY_MISMATCH');
 if((e.arena||edition?.reservedManifestId)&&row.manifest_id!==(e.arena?.manifestId??edition.reservedManifestId))throw Error('ARENA_ALBUM_BACK_MANIFEST_MISMATCH');
 if(edition&&(row.rules_version!=='micro-edition-v2:'+edition.editionId||row.edition!==microEditionLabel(edition.editionNumber)||row.background_color_hex!==edition.backsideColor.toUpperCase()))throw Error('MICRO_ALBUM_BACK_MISMATCH');
 if(edition?.reservedManifestId&&row.rarity!==edition.reservedRarity)throw Error('RESERVED_MICRO_RARITY_MISMATCH');
 buildAlbumBackReturn(row);
 return deliver(row,{env});
}
async function pendingIds(env,after){
 const c=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 try{
 await c.connect();await c.query('BEGIN READ ONLY');
 if((await c.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
 const r=await c.query("SELECT r.id::text AS id FROM public.ajine_sandbox_registrations r WHERE r.share_id ~ '^share_[0-9]+$' AND (r.arena_slot_number=0 OR (r.arena_slot_number>0 AND r.arena_gathering_inspected_at IS NOT NULL)) AND r.id >= $1 AND r.id > $2 AND NOT COALESCE(r.micro_edition_snapshot ? 'arenaReservedClaimId',false) AND NOT EXISTS (SELECT 1 FROM public.ajine_album_back_projection p WHERE p.registration_id=r.id::text) ORDER BY r.id LIMIT 10",[env.AJINE_ALBUM_BACK_MIN_REGISTRATION_ID,after]);
 await c.query('ROLLBACK');return r.rows.map(x=>x.id);
 }finally{await c.end().catch(()=>{});}
}
// Prioritize new reserved claims independently of the legacy back-artwork sweep.
async function pendingReservedArtworkIds(env){
 const c=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 try{
  await c.connect();await c.query('BEGIN READ ONLY');
  if((await c.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
  const r=await c.query(`SELECT r.id::text AS id FROM public.ajine_sandbox_registrations r
   WHERE r.micro_edition_snapshot ? 'arenaReservedClaimId' AND
    (NOT EXISTS(SELECT 1 FROM public.ajine_album_back_projection p WHERE p.registration_id=r.id::text)
     OR NOT EXISTS(SELECT 1 FROM public.ajine_mystery_preview_projection p WHERE p.registration_id=r.id::text))
    ORDER BY r.id LIMIT 25`);
  return r.rows.map(x=>x.id);
 }finally{await c.end().catch(()=>{});}
}
async function processReservedArtwork(env){
 const ids=await pendingReservedArtworkIds(env);
 if(!ids.length)return;
 const {assembleReservedArenaArtwork}=await import('./reservedArenaArtwork.mjs');
 const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:30000});
 try{
  await db.connect();
  if(!(await db.query('SELECT pg_try_advisory_lock(hashtext($1)) AS acquired',['reserved-arena-artwork'])).rows[0]?.acquired)return;
  for(const registrationId of ids){
   try{await assembleReservedArenaArtwork(db,{registrationId,env});console.info('RESERVED_ARENA_ARTWORK_DELIVERED',JSON.stringify({registrationId}));}
   catch(e){console.warn('RESERVED_ARENA_ARTWORK_HELD',JSON.stringify({registrationId,code:/^[A-Z_0-9]{1,80}$/.test(e.message??'')?e.message:'UNCLASSIFIED'}));}
  }
 }finally{await db.end().catch(()=>{});}
}
export function startAlbumBackAutomation(env=process.env){
 if(env.AJINE_ALBUM_BACK_AUTOMATION_ENABLED!=='true')return;
 if(!/^[1-9][0-9]*$/.test(env.AJINE_ALBUM_BACK_MIN_REGISTRATION_ID??'')||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL||env.AJINE_DIRECTUS_PREPRINT_READ_ENABLED!=='true'||!env.AJINE_DIRECTUS_ADMIN_TOKEN||(env.AJINE_ALBUM_BACK_RETURN_TOKEN??'').length<32){console.error('AJINE_ALBUM_BACK_AUTOMATION_CONFIG_HELD');return;}
 let running=false,after='0';
 const tick=async()=>{
 if(running)return;running=true;
 try{
 await processReservedArtwork(env).catch(e=>console.warn('RESERVED_ARENA_ARTWORK_SWEEP_HELD',/^[A-Z_0-9]{1,80}$/.test(e.message??'')?e.message:'UNCLASSIFIED'));
 const ids=await pendingIds(env,after);
 for(const id of ids){
 after=id;
 try{await queueAlbumBackRegistration(id,{env});console.info('AJINE_ALBUM_BACK_DELIVERED',JSON.stringify({registrationId:id}));}
 catch(e){console.warn('AJINE_ALBUM_BACK_HELD',JSON.stringify({registrationId:id,code:/^[A-Z_0-9]{1,80}$/.test(e.message??'')?e.message:'UNCLASSIFIED'}));}
 }
 if(ids.length<10)after='0';
 }catch(e){console.error('AJINE_ALBUM_BACK_SWEEP_HELD',/^[A-Z_0-9]{1,80}$/.test(e.message??'')?e.message:'UNCLASSIFIED');}
 finally{running=false;}
 };
 void tick();setInterval(tick,300000).unref();
}

