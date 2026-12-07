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
 if(existing){
   const result={created:false,id:existing.id,manifestMatches:existing.manifest_id===manifestId};
   if(existing.status!=="draft"||existing.edition_locked!==false||existing.opens_at!=null||existing.release_at!=null||existing.artist_name!==draft.artist_name)return result;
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
 try{const saved=await request(path,"POST",draft);return {created:true,id:saved.id};}
 catch(error){const saved=await lookup();if(saved)return {created:false,id:saved.id,manifestMatches:saved.manifest_id===manifestId};throw error;}
}
