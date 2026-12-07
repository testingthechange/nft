// Commercial projection for the Album Arena only. No checkout or allocation.
export function projectCommercialArena(row) {
 if (!row || !/^ALBUM-BETA-share_[0-9]+$/.test(row.album_id || "") || !row.manifest_id || row.id == null) throw Error("INVALID_CAMPAIGN");
 if (row.release_type !== "arena") return null;
 if (!Number.isSafeInteger(row.initial_pool_size) || row.initial_pool_size < 1 || !Number.isSafeInteger(row.current_pool_size) || row.current_pool_size < row.initial_pool_size || !Number.isSafeInteger(row.campaign_ceiling) || row.campaign_ceiling < row.current_pool_size) throw Error("INVALID_POOL");
 return {album_id:row.album_id,manifest_id:row.manifest_id,campaign_id:String(row.id),album_title:row.album_title,artist_name:row.artist_name,manifest_url:row.manifest_url,source_artwork_url:row.source_artwork_url??null,release_type:"arena",initial_pool_size:row.initial_pool_size,current_pool_size:row.current_pool_size,campaign_ceiling:row.campaign_ceiling};
}
export async function pushCommercialArena(row,{token,fetcher=fetch}={}) {
 if(!token)throw Error("COMMERCIAL_WRITE_TOKEN_REQUIRED");
 const data=projectCommercialArena(row);
 if(!data)return {skipped:true};
 const base="https://directus-otul.onrender.com/items/AJINE_Album_Arena_Rooms";
 const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
 async function request(url,method="GET",body){
 const r=await fetcher(url,{method,headers,redirect:"error",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error("COMMERCIAL_ARENA_HTTP_"+r.status);
 return (await r.json()).data;
 }
 const query=new URLSearchParams({"filter[album_id][_eq]":data.album_id,limit:"2"});
 const rows=await request(base+"?"+query);
 if(!Array.isArray(rows)||rows.length>1)throw Error("AMBIGUOUS_ROOM");
 if(rows.length){if(Object.keys(data).some(k=>rows[0][k]!==data[k]))await request(base+"/"+encodeURIComponent(rows[0].id),"PATCH",data);}
 else await request(base,"POST",data);
 const verified=await request(base+"?"+query);
 if(!Array.isArray(verified)||verified.length!==1||Object.keys(data).some(k=>verified[0][k]!==data[k]))throw Error("ROOM_READBACK_FAILED");
 return {stored:true,album_id:data.album_id,room_id:verified[0].id};
}
