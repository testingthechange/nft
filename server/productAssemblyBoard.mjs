import {assembleStoredMysteryArtwork} from './productAssemblyArtwork.mjs';
// Internal assembly boundary; no inventory writes or delivery authority.
export function assembleProduct({micro,macro}={}){
 const valid=v=>typeof v==='string'&&v.trim().length>0;
 const keys=['registrationId','albumId','copyNumber'];
 if(!micro||micro.verifiedRegistration!==true||!keys.every(k=>valid(micro[k])))throw Error('VERIFIED_MICRO_REQUIRED');
 if(!macro)return {status:'waiting_for_macro',ready:false};
 if(!keys.every(k=>macro[k]===micro[k]))throw Error('ASSEMBLY_IDENTITY_MISMATCH');
 if(macro.confirmed!==true)return {status:'waiting_for_macro',ready:false};
 if(!['assignmentRef','characterCode','rarityTier','releaseId'].every(k=>valid(macro[k])))throw Error('CONFIRMED_MYSTERY_REQUIRED');
 if(micro.nftConfirmed!==true)return {status:'waiting_for_nft',ready:false};
 return {status:'assembled',ready:true,registrationId:micro.registrationId,albumId:micro.albumId,copyNumber:micro.copyNumber,mystery:{assignmentRef:macro.assignmentRef,releaseId:macro.releaseId,characterCode:macro.characterCode,rarityTier:macro.rarityTier},deliveryAuthorized:false};
}

// Separate artwork stage: no mint or delivery authorization.
export async function assembleProductArtwork(db,{board,readArtwork}={}){
 return assembleStoredMysteryArtwork(db,{board,readArtwork});
}

// Separate mock-only artwork entry point, never called by the production path.
export {assembleSandboxMockMysteryArtwork as assembleSandboxMockProductArtwork} from './productAssemblyArtwork.mjs';
