import {readAlbumArenaManifest,projectAlbumArenaManifest} from "./albumArenaManifestProjection.mjs";
const base="https://directus-on-nft.onrender.com";
export async function createAlbumArenaDraft({share,arenaEnabled,manifestId},{token,fetcher=fetch}={}){
 if(arenaEnabled!==true||typeof manifestId!=="string"||!manifestId.trim()||!token)throw Error("INTAKE_NOT_AUTHORIZED");
 const row=await readAlbumArenaManifest(share,{fetcher,sourceToken:process.env.AJINE_THIRD_PARTY_DIRECTUS_TOKEN});
 const draft=projectAlbumArenaManifest(row,{arenaEnabled});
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
 if(existing)return {created:false,id:existing.id,manifestMatches:existing.manifest_id===manifestId};
 try{const saved=await request(path,"POST",draft);return {created:true,id:saved.id};}
 catch(error){const saved=await lookup();if(saved)return {created:false,id:saved.id,manifestMatches:saved.manifest_id===manifestId};throw error;}
}
