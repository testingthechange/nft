import {readAlbumArenaManifest,projectAlbumArenaManifest} from "./albumArenaManifestProjection.mjs";
const base="https://directus-on-nft.onrender.com";
export async function createAlbumArenaDraft({share,arenaEnabled,manifestId,releaseProfile=false},{token,fetcher=fetch,allowLegacyBackfill=false}={}){
 if((!releaseProfile&&arenaEnabled!==true)||typeof manifestId!=="string"||!manifestId.trim()||!token)throw Error("INTAKE_NOT_AUTHORIZED");
 const row=await readAlbumArenaManifest(share,{fetcher,sourceToken:process.env.AJINE_THIRD_PARTY_DIRECTUS_TOKEN});
 const draft=projectAlbumArenaManifest(row,{arenaEnabled,releaseProfile});
 if(draft.manifest_id!==manifestId)throw Error("MANIFEST_CHANGED");
 const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
 async function request(path,method="GET",body){
 const r=await fetcher(base+path,{method,headers,redirect:"error",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error("DIRECTUS_"+r.status);
 return (await r.json()).data;
 }
 const field=await request("/fields/AJINE_Album_Campaigns/album_id");
 if(field?.schema?.is_unique!==true)throw Error("UNIQUE_ALBUM_ID_REQUIRED");
 const path="/items/AJINE_Album_Campaigns";
 const query=new URLSearchParams({"filter[album_id][_eq]":draft.album_id,limit:"2"});
 async function lookup(){const rows=await request(path+"?"+query);if(!Array.isArray(rows)||rows.length>1)throw Error("AMBIGUOUS_CAMPAIGN");return rows[0];}
 const existing=await lookup();
 const latest={latest_manifest_id:draft.manifest_id,latest_manifest_url:draft.manifest_url,latest_published_at:new Date(row.publishedAt).toISOString(),latest_publication_status:row.status_,latest_album_title:draft.album_title};
 if(existing){
   const result={created:false,id:existing.id,manifestMatches:existing.manifest_id===manifestId};
   if(releaseProfile){
     const previous=Date.parse(existing.latest_published_at);
     if(!Number.isFinite(previous)||Date.parse(latest.latest_published_at)>previous||(Date.parse(latest.latest_published_at)===previous&&existing.latest_manifest_id===manifestId&&existing.latest_publication_status!==row.status_)){
       await request(path+"/"+encodeURIComponent(existing.id),"PATCH",latest);
       const verified=await lookup();
       if(verified?.latest_manifest_id!==manifestId||Date.parse(verified?.latest_published_at)!==Date.parse(latest.latest_published_at)||verified?.latest_publication_status!==row.status_)throw Error("LATEST_PUBLICATION_READBACK_FAILED");
       result.publicationUpdated=true;
     }
   }
   if(existing.status!=="draft"||existing.edition_locked!==false||existing.opens_at!=null||existing.release_at!=null||existing.artist_name!==draft.artist_name)return result;
   if(releaseProfile && row.status_==="holding" && existing.manifest_id!==manifestId){
     if(existing.release_type_locked!==false || existing.schedule_hold!==true) return result;
     // Conditional update is enforced by database trigger; checkout guards also reject identity changes.
     await request(path+"/"+encodeURIComponent(existing.id),"PATCH",{manifest_id:draft.manifest_id,manifest_url:draft.manifest_url,album_title:draft.album_title,release_type:"pending",schedule_hold:true});
     const verified=await lookup();
     if(verified?.manifest_id!==manifestId||verified?.release_type!=="pending")throw Error("PUBLICATION_RESET_READBACK_FAILED");
     return {...result,manifestMatches:true,reset:true};
   }
   const keys=["manifest_id","manifest_url","album_title"];
   if(keys.some(k=>existing[k]!=null&&existing[k]!==draft[k]))return {...result,manifestMatches:false};
   const patch=Object.fromEntries(keys.filter(k=>existing[k]===null).map(k=>[k,draft[k]]));
   if(!Object.keys(patch).length)return result;
   // Explicit maintenance opt-in; background sync never modifies legacy records.
   if(!allowLegacyBackfill)return result;
   if(keys.some(k=>existing[k]===undefined))throw Error("MANIFEST_FIELDS_UNREADABLE");
   const current=await lookup();
   if(!current||current.id!==existing.id||current.status!=="draft"||current.edition_locked!==false||current.opens_at!=null||current.release_at!=null||current.artist_name!==draft.artist_name||keys.some(k=>current[k]!==existing[k]))throw Error("LEGACY_DRAFT_CHANGED");
   await request(path+"/"+encodeURIComponent(existing.id),"PATCH",patch);
   const verified=await lookup();
   if(!verified||verified.id!==existing.id||keys.some(k=>verified[k]!==draft[k]))throw Error("LEGACY_BACKFILL_READBACK_FAILED");
   return {...result,manifestMatches:true,backfilled:true};
 }
 try{const saved=await request(path,"POST",releaseProfile?{...draft,...latest}:draft);return {created:true,id:saved.id};}
 catch(error){const saved=await lookup();if(saved)return {created:false,id:saved.id,manifestMatches:saved.manifest_id===manifestId};throw error;}
}
