import {readVerifiedBlockRadiusManifest} from './nftBetaMetadataEndpoint.mjs';
import {skinMarket} from './skinMarketplaceLab.mjs';
import {readProvenanceAlbums} from './provenanceAlbums.mjs';
import {requestProvenancePin,verifyProvenancePin,provenanceProfile,revokeProvenanceSession} from './provenanceIdentity.mjs';
import {createHash,timingSafeEqual} from 'node:crypto';
export const PROVENANCE_PREFIX='/api/provenance/v1/';
const digest=v=>createHash('sha256').update(v).digest();
function allowedEmail(email){return typeof email==='string'&&[process.env.AJINE_PROVENANCE_TEST_EMAIL,process.env.AJINE_PROVENANCE_TEST_EMAIL_2].filter(Boolean).map(v=>v.trim().toLowerCase()).filter(Boolean).includes(email.trim().toLowerCase());}
function enabled(){return process.env.AJINE_PROVENANCE_AUTH_ENABLED==='true'&&Boolean(process.env.AJINE_PROVENANCE_TEST_EMAIL?.trim())&&/^[a-f0-9]{64}$/i.test(process.env.AJINE_PROVENANCE_TEST_ACCESS_HASH||'');}
function pilotAccess(req){const key=req.headers['x-provenance-test-access'];return typeof key==='string'&&key.length>=32&&key.length<=128&&timingSafeEqual(digest(key),Buffer.from(process.env.AJINE_PROVENANCE_TEST_ACCESS_HASH,'hex'));}
export async function provenanceGateway(req,res,path,json,readJson){
 if(!path.startsWith(PROVENANCE_PREFIX))return false;
 const route=path.slice(PROVENANCE_PREFIX.length);
 if(route==='status'){json(res,req.method==='GET'?200:405,req.method==='GET'?{ok:true,version:1,authentication:enabled()?'controlled':'inactive'}:{ok:false});return true;}
 const methods={'auth/request-pin':'POST','auth/verify-pin':'POST','auth/profile':'GET','auth/logout':'POST','albums':'GET','export/preview':'POST','market':'POST'};
 if(!Object.hasOwn(methods,route)){json(res,404,{ok:false});return true;}
 if(!enabled()){json(res,503,{ok:false,error:'provenance_auth_inactive'});return true;}
 if(req.method!==methods[route]){json(res,405,{ok:false});return true;}
 if(!pilotAccess(req)){json(res,403,{ok:false});return true;}
 let exportStage='authentication';
 try{
 let result;
 const token=typeof req.headers.authorization==='string'&&req.headers.authorization.startsWith('Bearer ')?req.headers.authorization.slice(7):'';
 if(route==='auth/request-pin'){
 const body=await readJson(req);
 if(!allowedEmail(body?.email)){json(res,403,{ok:false});return true;}
 result=await requestProvenancePin(body.email);
 }else if(route==='auth/verify-pin'){const body=await readJson(req);result=await verifyProvenancePin(body?.challengeId,body?.code);}
 else if(route==='auth/profile')result=await provenanceProfile(token);
 else if(route==='albums'){res.setHeader('Cache-Control','no-store');result=await readProvenanceAlbums(token,{labCollection:true});}
 else if(route==='export/preview'){
 res.setHeader('Cache-Control','no-store');
 const p=await provenanceProfile(token,{internal:true});
 if(p.status!==200||!allowedEmail(p.email)){json(res,403,{ok:false});return true;}
 exportStage='request_validation';
 const body=await readJson(req);
 if(!body||Object.keys(body).join(',')!=='request_id'||typeof body.request_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.request_id)){json(res,400,{ok:false});return true;}
 exportStage='ownership_lookup';
 const a=await readProvenanceAlbums(token,{labCollection:true});
 if(a.status!==200){json(res,403,{ok:false});return true;}
 exportStage='holding_room_read';
 const {previewHoldingRoomOutgoing}=await import('./exportHoldingRoomPreview.mjs');
 const preview=await previewHoldingRoomOutgoing(body.request_id);
 exportStage='ownership_match';
 const reg=preview.package.registration;
 if(!a.albums?.some(x=>String(x.registrationId)===reg.registrationId&&x.copyNumber===reg.copyNumber&&x.albumId===reg.albumId)){json(res,403,{ok:false});return true;}
 console.info('AJINE_PHONE_EXPORT_PREVIEW_READY',JSON.stringify({request_id:body.request_id,fields:11}));
 json(res,200,{ok:true,...preview,mode:'phone_test_preview'});
 return true;
 }
 else if(route==='market'){
 const p=await provenanceProfile(token,{internal:true});
 if(p.status!==200||!allowedEmail(p.email)){json(res,403,{ok:false});return true;}
 const body=await readJson(req);
 if(body?.action==='list'){
 const a=await readProvenanceAlbums(token);
 const item=a.albums?.find(x=>String(x.registrationId)===String(body.registrationId));
 if(!item){json(res,400,{ok:false});return true;}
 result={status:200,...await skinMarket(p.accountId,{action:'list',amount:body.amount},{registeredAlbum:item})};
 }else if(['read','messages','mark_read','bid','respond','edit','remove','cancel','ready','prepare','payment_sent','payment_not_received','release'].includes(body?.action))result={status:200,...await skinMarket(p.accountId,body)};
 else result={status:400};
 if(body?.action==='read'&&Array.isArray(result.listings)&&result.listings.some(l=>l.album_id==='ALBUM-BETA-share_475784')){
  try{
   const manifest=await readVerifiedBlockRadiusManifest({});
   result.listings=result.listings.map(l=>l.album_id==='ALBUM-BETA-'+manifest.shareId?{...l,album_title:manifest.albumTitle,artist:manifest.artist,coverUrl:manifest.coverUrl}:l);
  }catch{ /* Preserve marketplace availability if published artwork is unavailable. */ }
 }
 }
 else result=await revokeProvenanceSession(token);
 const {status,...payload}=result;
 json(res,status,{ok:status===200,...payload});
 }catch(e){
 if(route==='export/preview'){
  const safe=['EXPORT_PREVIEW_HELD','EXPORT_PREVIEW_INCOMPLETE','ALBUM_READBACK_UNAVAILABLE'];
  console.warn('AJINE_PHONE_EXPORT_PREVIEW_FAILURE',JSON.stringify({stage:exportStage,reason:safe.includes(e?.message)?e.message:/^[0-9A-Z]{5}$/.test(e?.code||'')?e.code:'INTERNAL'}));
 }
 const known=['TRANSFER_CONFIRMATION_REQUIRED','INVALID_TRANSFER_STATE','READINESS_CONFIRMATION_REQUIRED','INVALID_ASSET','ASSET_ALREADY_LISTED','CANCEL_CONFIRMATION_REQUIRED','CONTACT_CONSENT_REQUIRED','INVALID_CONTACT_EMAIL','INVALID_CONTACT_PHONE','LISTING_RESERVED','INVALID_OFFER','INVALID_LISTING','RESOLVE_OFFERS_FIRST','INVALID_AMOUNT','INVALID_MESSAGE'];
 if(route==='market'){
  const reason=known.includes(e?.message)?e.message:null;
  console.warn('PROVENANCE_MARKET_FAILURE',reason||(/^[0-9A-Z]{5}$/.test(e?.code||'')?e.code:'INTERNAL'));
  if(reason){json(res,400,{ok:false,error:reason});return true;}
 }
 json(res,[400,413,415].includes(e?.http)?e.http:503,{ok:false});
 }
 return true;
}
