import {gatherAlbumBackArtwork} from './albumBackGathering.mjs';
import {generateAlbumBack} from './albumBackGenerator.mjs';

// Internal preview only. Caller supplies trusted registration and edition rules.
export function previewAlbumBack(board,rules,{campaignId}={}){
 if(board?.mode!=='verified_projection'||board.stored!==false||board.minted!==false)throw Error('VERIFIED_PREVIEW_BOARD_REQUIRED');
 const a=board.groups?.albumArtwork;
 const ready=k=>{if(a?.[k]?.status!=='ready')throw Error('ARTWORK_NOT_READY: '+k);return a[k].value;};
 const tracks=ready('albumPlaylist');
 if(!Array.isArray(tracks)||tracks.reduce((sum,t)=>sum+t.durationSeconds,0)!==ready('totalDurationSeconds'))throw Error('ARTWORK_DURATION_MISMATCH');
 const registration=board.groups?.registration;
 for(const k of ['registrationId','albumId','copyNumber']){
  if(registration?.[k]?.status!=='ready'||registration[k].value!==board.identity?.[k])throw Error('REGISTRATION_IDENTITY_MISMATCH');
 }
 const result=generateAlbumBack({registration:{...board.identity,campaignId},album:{albumId:board.identity.albumId,manifestId:ready('manifestId'),title:ready('albumTitle'),artist:ready('artist'),tracks},rules});
 return {...result,previewOnly:true,stored:false,minted:false};
}
export async function gatherAlbumBackPreview(input,{rules,campaignId,fetcher=fetch}={}){
 const board=await gatherAlbumBackArtwork(input,{fetcher});
 return previewAlbumBack(board,rules,{campaignId});
}
