// One-shot operator pilot: read verified commercial purchase + copy and store immutable album back.
// No browser route, background job, or changes to registration/mint/burn pipelines.
import {readVerifiedBetaRegistration} from '../server/pipeline1BetaNftRegistrationEvidence.mjs';
import {gatherAlbumBackPreview} from '../server/albumBackPreview.mjs';
import {storeAlbumBack} from '../server/albumBackRegistry.mjs';

const registrationId=process.argv[2];
if(!/^[1-9][0-9]*$/.test(registrationId??''))throw Error('USAGE: node scripts/register-album-back.mjs <registrationId>');
if(process.env.REGISTER_ALBUM_BACK!=='YES')throw Error('REGISTER_ALBUM_BACK=YES_REQUIRED');
const token=process.env.AJINE_DIRECTUS_ADMIN_TOKEN;
if(!token)throw Error('AJINE_DIRECTUS_ADMIN_TOKEN_REQUIRED');

const evidence=await readVerifiedBetaRegistration({registrationId});
if(evidence.verified!==true||evidence.registrationVerified!==true||evidence.paymentRecordMatched!==true||evidence.ownershipVerified!==true||evidence.source!=='commercial-postgres-readback')throw Error('REGISTRATION_EVIDENCE_UNVERIFIED');
const verifiedRegistration={verified:true,record:{
  registration_id:evidence.registrationId,
  album_id:evidence.albumId,
  album_copy_number:evidence.copyNumber
}};
const url=new URL('https://directus-on-nft.onrender.com/items/Album_Edition_Rules');
url.searchParams.set('filter[album_id][_eq]',evidence.albumId);
url.searchParams.set('filter[enabled][_eq]','true');
url.searchParams.set('limit','100');
url.searchParams.set('fields','album_id,campaign_id,rules_version,edition,rarity,background_color_name,background_color_hex,text_color_hex,start_copy,end_copy,edition_quantity,design_template,enabled');
const res=await fetch(url,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(30000)});
if(!res.ok)throw Error('EDITION_RULES_HTTP_'+res.status);
const rules=(await res.json()).data;
if(!Array.isArray(rules)||rules.length<1||rules.length>=100||rules.some(r=>r.campaign_id))throw Error('EDITION_RULES_UNVERIFIED_OR_CAMPAIGN_REQUIRED');
const preview=await gatherAlbumBackPreview({verifiedRegistration},{rules});
const result=await storeAlbumBack({verifiedRegistration,preview},{token});
const record=result.record;
console.log(JSON.stringify({registration_id:record.registration_id,album_id:record.album_id,copy_number:record.copy_number,edition:record.edition,rarity:record.rarity,background_color_hex:record.background_color_hex,artwork_sha256:record.artwork_sha256,status:record.status,stored:result.stored,created:result.created,source:evidence.source},null,2));
