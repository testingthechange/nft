import {albumArenaSchedule} from "./albumArenaSchedulePolicy.mjs";
import {readArenaEdition} from "./arenaEditionCalibration.mjs";
const URL_BASE="https://directus-on-nft.onrender.com";
export async function readAlbumArenaSchedule(share,{token,fetcher=fetch,now=Date.now()}={}){
 if(!/^share_[0-9]+$/.test(share||""))throw Error("INVALID_SHARE");
 if(!token)throw Error("ALBUM_ARENA_DIRECTUS_TOKEN_REQUIRED");
 const albumId="ALBUM-BETA-"+share;
 const url=new URL("/items/AJINE_Album_Campaigns",URL_BASE);
 url.search=new URLSearchParams({"filter[album_id][_eq]":albumId,fields:"id,album_id,manifest_id,status,opens_at,album_release_at,release_at,schedule_hold,edition_locked,release_mode,prepaid_price_cents,current_pool_size,campaign_ceiling,first_copy_number,last_copy_number",limit:"2"}).toString();
 const response=await fetcher(url.href,{headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error("ALBUM_ARENA_SCHEDULE_HTTP_"+response.status);
 const rows=(await response.json()).data;
 if(!Array.isArray(rows)||rows.length!==1||rows[0]?.album_id!==albumId)throw Error("ALBUM_ARENA_SCHEDULE_UNAVAILABLE");
 const c=rows[0];
 if(typeof c.manifest_id!=="string"||!c.manifest_id.trim())throw Error("ALBUM_ARENA_MANIFEST_REQUIRED");
 const result=albumArenaSchedule(c,now);
 // Dates are only exposed for a fully configured, released-for-scheduling campaign.
 const validDate=v=>typeof v==="string"&&/(?:Z|[+-][0-9]{2}:[0-9]{2})$/.test(v)&&Number.isFinite(Date.parse(v));
 const configured=[c.opens_at,c.album_release_at,c.release_at].every(validDate)&&Date.parse(c.opens_at)<Date.parse(c.album_release_at)&&Date.parse(c.album_release_at)<=Date.parse(c.release_at);
 const active=c.status==="published"&&c.schedule_hold===false&&configured;
 const price=c.prepaid_price_cents,capacity=c.current_pool_size,ceiling=c.campaign_ceiling,first=c.first_copy_number,last=c.last_copy_number;
 const validTerms=[price,capacity,ceiling,first,last].every(Number.isSafeInteger)&&price>0&&capacity>0&&ceiling>=capacity&&first>0&&last>=first&&last-first+1===ceiling;
 const microEdition=active&&validTerms?await readArenaEdition(c,{token,fetcher}):null;
 const purchaseTerms=microEdition?{priceCents:price,currency:"usd",capacity,ceiling,firstCopyNumber:first,lastCopyNumber:last,microEdition}:null;
 return {purchaseTerms,albumId,manifestId:c.manifest_id,presaleOpen:!!purchaseTerms&&result.presaleOpen,publicReleaseAllowed:!!purchaseTerms&&result.publicReleaseAllowed,dropDue:!!purchaseTerms&&result.dropDue,dates:purchaseTerms?{presaleOpensAt:new Date(c.opens_at).toISOString(),albumReleaseAt:new Date(c.album_release_at).toISOString(),arenaDropAt:new Date(c.release_at).toISOString()}:null,readOnly:true};
}
