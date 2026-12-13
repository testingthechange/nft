import {mysteryPreviewRequired} from './mysteryPreviewMetadata.mjs';
import {createHash} from 'node:crypto';
export async function deliverMysteryPreview(board,{env=process.env,fetcher=fetch}={}){
 const p=board?.groups?.albumRarity?.mysteryCardPreview;
 if(p?.registryStored!==true||p.preview!==true||p.assigned!==false||p.finalized!==false||!(/^[1-9][0-9]*$/).test(p.registrationId)||!(/^ALBUM-BETA-share_[0-9]+$/).test(p.albumId)||!(/^COPY-BETA-[1-9][0-9]*$/).test(p.copyNumber)||(p.registrationId==='32'?(p.albumId!=='ALBUM-BETA-share_778187'||p.copyNumber!=='COPY-BETA-3'):!mysteryPreviewRequired(p.registrationId,env))||p.characterCode!=='AJINE-01'||(typeof p.front?.text!=='string'||!p.front.text.trim())||p.back?.template!=='mystery-back-preview-v1'||typeof p.back.svg!=='string'||createHash('sha256').update(p.back.svg).digest('hex')!==p.back.artworkSha256)throw Error('VERIFIED_MYSTERY_PREVIEW_REQUIRED');
 const token=env.AJINE_ALBUM_BACK_RETURN_TOKEN;
 if(!token||token.length<32)throw Error('ALBUM_BACK_RETURN_TOKEN_REQUIRED');
 const payload={schemaVersion:'ajine.mystery-preview-return.v1',registration_id:p.registrationId,album_id:p.albumId,copy_number:p.copyNumber,character_code:p.characterCode,front_text:p.front.text,back_artwork:p.back.svg,artwork_sha256:p.back.artworkSha256,design_template:p.back.template,preview:true,assigned:false,finalized:false};
 const r=await fetcher('https://stripe-beta.onrender.com/api/registration/mystery-preview/return',{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
 if(!r.ok)throw Error('MYSTERY_RETURN_HTTP_'+r.status);
 const data=await r.json();
 if(data.ok!==true||data.stored!==true||data.registrationMatched!==true||data.artwork_sha256!==payload.artwork_sha256)throw Error('MYSTERY_RETURN_UNCONFIRMED');
 return {stored:true,registrationMatched:true,artwork_sha256:data.artwork_sha256};
}
