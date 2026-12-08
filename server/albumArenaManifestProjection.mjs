// JSON projection only; no network writes or publication.
export function projectAlbumArenaManifest(row,{arenaEnabled=false,releaseProfile=false}={}){
 if(!releaseProfile&&(arenaEnabled!==true||row?.album_arena_enabled!==true))throw Error("ARENA_NOT_SELECTED");
 const share=row?.shareId||row?.share_id;
 if(!/^share_[0-9]+$/.test(share||"")||!(releaseProfile?["holding","live"].includes(row.status_):row.status_==="live")||!Number.isFinite(Date.parse(row.publishedAt)))throw Error("INVALID_MANIFEST");
 if(row.shareId&&row.share_id&&row.shareId!==row.share_id)throw Error("SHARE_MISMATCH");
 const url="https://smartb5ajine.onrender.com/api/manifests/"+share;
 if(row.manifestUrl!==url)throw Error("MANIFEST_URL_MISMATCH");
 for(const key of ["publishId","albumTitle","artistName"])if(typeof row[key]!=="string"||!row[key].trim())throw Error("MISSING_"+key);
 return {...(releaseProfile?{release_type:"pending",schedule_hold:true}:{}),album_id:"ALBUM-BETA-"+share,manifest_id:row.publishId,manifest_url:url,album_title:row.albumTitle,artist_name:row.artistName,campaign_name:row.albumTitle,status:"draft",initial_pool_size:500,current_pool_size:500,campaign_ceiling:500,expansion_increment:500,expansion_enabled:false,edition_locked:false,release_mode:"manual"};
}
export async function readAlbumArenaManifest(share,{fetcher=fetch,sourceToken}={}){
 if(!/^share_[0-9]+$/.test(share||""))throw Error("INVALID_SHARE");
 const url=new URL("https://directus-otul.onrender.com/items/player_manifests");
 url.searchParams.set("filter[_or][0][share_id][_eq]",share);
 url.searchParams.set("filter[_or][1][shareId][_eq]",share);
 url.searchParams.set("fields","share_id,shareId,publishId,publishedAt,albumTitle,artistName,manifestUrl,status_,album_arena_enabled");
 url.searchParams.set("limit","50");
 const r=await fetcher(url.href,{redirect:"error",headers:{Accept:"application/json",...(sourceToken?{Authorization:"Bearer "+sourceToken}:{})},signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error("MANIFEST_HTTP_"+r.status);
 const rows=(await r.json()).data;
 if(!Array.isArray(rows)||!rows.length||rows.length>=50)throw Error("UNVERIFIED_MANIFEST");
 const sorted=rows.filter(x=>(x.shareId||x.share_id)===share&&Number.isFinite(Date.parse(x.publishedAt))).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 if(!sorted.length||sorted.length>1&&Date.parse(sorted[0].publishedAt)===Date.parse(sorted[1].publishedAt))throw Error("AMBIGUOUS_MANIFEST");
 return sorted[0];
}
