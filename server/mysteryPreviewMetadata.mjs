import {createHash} from 'node:crypto';
import {gatherRegisteredMysteryPreview} from './mysteryCardPreviewRegistry.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
// Explicit sandbox cohort only; never retroactively change earlier NFT metadata.
export function mysteryPreviewRequired(registrationId,env=process.env){
 const floor=env.AJINE_MYSTERY_PREVIEW_MIN_REGISTRATION_ID;
 if(env.AJINE_MYSTERY_PREVIEW_PREMINT_ENABLED!=='true')return false;
 if(!/^[1-9][0-9]*$/.test(floor??'')||BigInt(floor)<=32n)throw Error('MYSTERY_PREVIEW_COHORT_REQUIRED');
 return BigInt(registrationId)>=BigInt(floor);
}
export async function prepareMysteryPreviewMetadata(e,{gather=gatherRegisteredMysteryPreview}={}){
 if(e?.verified!==true||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true)throw Error('VERIFIED_REGISTRATION_REQUIRED');
 const board=await gather({verifiedRegistration:{verified:true,record:{registration_id:e.registrationId,album_id:e.albumId,album_copy_number:e.copyNumber}}});
 const p=board.groups.albumRarity.mysteryCardPreview;
 if(p.registryStored!==true||p.preview!==true||p.assigned!==false||p.finalized!==false||p.registrationId!==e.registrationId||p.albumId!==e.albumId||p.copyNumber!==e.copyNumber||(typeof p.front.text!=='string'||!p.front.text.trim())||p.front.artworkFileId!==null||hash(p.back.svg)!==p.back.artworkSha256)throw Error('MYSTERY_PREVIEW_NOT_VERIFIED');
 return Object.freeze({schemaVersion:'ajine.mystery-preview-metadata.v1',characterCode:p.characterCode,frontSha256:hash(p.front.text),backSha256:p.back.artworkSha256,template:p.back.template,preview:true,assigned:false,finalized:false});
}
