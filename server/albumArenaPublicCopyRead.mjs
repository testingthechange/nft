import {readAlbumArenaManifest} from "./albumArenaManifestProjection.mjs";
import {publicAlbumCopyPolicy} from "./albumArenaPublicCopyPolicy.mjs";
import {readArenaEdition} from './arenaEditionCalibration.mjs';
import {albumArenaSchedule} from "./albumArenaSchedulePolicy.mjs";

const DIRECTUS="https://directus-on-nft.onrender.com";

// Authenticated, read-only projection. This never allocates a number.
// Missing campaign is only safe for a source manifest explicitly opted OUT of Arena.
export async function readAlbumArenaPublicCopy(share,{sourceToken,token,fetcher=fetch,readManifest=readAlbumArenaManifest,readEdition=readArenaEdition,now=Date.now()}={}){
 if(!/^share_[0-9]+$/.test(share||""))throw Error("INVALID_SHARE");
 if(!sourceToken||!token)throw Error("ALBUM_PUBLIC_COPY_TOKENS_REQUIRED");
 const manifest=await readManifest(share,{sourceToken,fetcher});
 const selected=manifest?.album_arena_enabled;
 if(manifest?.status_!=="live"||(manifest.shareId||manifest.share_id)!==share)throw Error("ALBUM_SOURCE_MANIFEST_UNVERIFIED");
 if(typeof selected!=="boolean")throw Error("ALBUM_ARENA_SELECTION_UNVERIFIED");
 const albumId="ALBUM-BETA-"+share,manifestId=manifest.publishId;
 if(typeof manifestId!=="string"||!manifestId.trim())throw Error("ALBUM_MANIFEST_ID_UNVERIFIED");
 const url=new URL("/items/AJINE_Album_Campaigns",DIRECTUS);
 url.search=new URLSearchParams({"filter[album_id][_eq]":albumId,fields:"id,album_id,manifest_id,status,release_type,current_pool_size,opens_at,album_release_at,release_at,schedule_hold,edition_locked,expansion_enabled,first_copy_number,last_copy_number,campaign_ceiling,release_mode",limit:"2"}).toString();
 const response=await fetcher(url.href,{headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error("ALBUM_PUBLIC_COPY_DIRECTUS_HTTP_"+response.status);
 const rows=(await response.json()).data;
 if(!Array.isArray(rows)||rows.length>1)throw Error("ALBUM_PUBLIC_COPY_CAMPAIGN_UNVERIFIED");
 const campaign=rows.length===1?rows[0]:null;
 const result=publicAlbumCopyPolicy({arenaEnabled:selected,campaign,albumId,manifestId});
 const due=!selected||campaign&&albumArenaSchedule(campaign,now).publicReleaseAllowed===true;
 let allowed=result.allowed===true&&due===true,reason=allowed?null:result.allowed===true?"PUBLIC_RELEASE_NOT_DUE":result.reason;
 let arenaMicroEdition=null,publicMicroEdition=null;
 if(allowed&&selected){
  arenaMicroEdition=campaign.release_type==='arena'?await readEdition(campaign,{token,fetcher}):null;
  if(!arenaMicroEdition){allowed=false;reason='ARENA_EDITION_REQUIRED';}
  else{
   const next=result.firstPublicCopy;
   publicMicroEdition=next<=arenaMicroEdition.lastCopy?arenaMicroEdition:await readEdition({...campaign,first_copy_number:next,last_copy_number:next,campaign_ceiling:1,current_pool_size:1},{token,fetcher});
   if(!publicMicroEdition){allowed=false;reason='PUBLIC_EDITION_REQUIRED';}
  }
 }
 return Object.freeze({albumId,manifestId,arenaEnabled:selected,allowed,firstPublicCopy:allowed?result.firstPublicCopy:null,reason,...(allowed&&selected?{arenaMicroEdition,publicMicroEdition}:{}),readOnly:true});
}
