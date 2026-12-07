import {createAlbumArenaDraft} from "./albumArenaDraftWriter.mjs";
const SOURCE="https://directus-otul.onrender.com";
export async function syncEligibleAlbumArenaDrafts({sourceToken=process.env.AJINE_THIRD_PARTY_DIRECTUS_TOKEN,nftToken=process.env.AJINE_DIRECTUS_TOKEN,fetcher=fetch,writeDraft=createAlbumArenaDraft}={}){
 if(!sourceToken||!nftToken)throw Error("ARENA_SYNC_TOKENS_REQUIRED");
 const url=new URL("/items/player_manifests",SOURCE);
 url.searchParams.set("filter[status_][_eq]","live");
 url.searchParams.set("filter[album_arena_enabled][_eq]","true");
 url.searchParams.set("fields","share_id,shareId,publishId,publishedAt,status_,album_arena_enabled");
 url.searchParams.set("limit","100");
 const response=await fetcher(url.href,{headers:{Authorization:"Bearer "+sourceToken,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error("ARENA_MANIFEST_SCAN_HTTP_"+response.status);
 const rows=(await response.json()).data;
 if(!Array.isArray(rows)||rows.length>=100)throw Error("ARENA_MANIFEST_SCAN_UNBOUNDED");
 const seen=new Set(),out={scanned:rows.length,created:0,existing:0,held:0};
 for(const row of rows){
   const share=row.shareId||row.share_id;
   if(row.album_arena_enabled!==true||row.status_!=="live"||!/^share_[0-9]+$/.test(share||"")||typeof row.publishId!=="string"||seen.has(share)){out.held++;continue;}
   seen.add(share);
   try{
     const result=await writeDraft({share,arenaEnabled:true,manifestId:row.publishId},{token:nftToken,fetcher});
     if(!result.created&&result.manifestMatches===false){out.held++;continue;}
     out[result.created?"created":"existing"]++;
   }catch(error){out.held++;console.warn("AJINE_ALBUM_ARENA_DRAFT_HELD",String(error.message).slice(0,80));}
 }
 return out;
}
export function startAlbumArenaJsonSync(){
 if(process.env.AJINE_ALBUM_ARENA_AUTODRAFT_ENABLED!=="true")return false;
 if(!process.env.AJINE_THIRD_PARTY_DIRECTUS_TOKEN||!process.env.AJINE_DIRECTUS_TOKEN){console.warn("AJINE_ALBUM_ARENA_SYNC_HELD_CONFIGURATION");return false;}
 let running=false;
 async function run(){
  if(running)return;
  running=true;
  try{const result=await syncEligibleAlbumArenaDrafts();console.info("AJINE_ALBUM_ARENA_SYNC",JSON.stringify(result));}
  catch(e){console.warn("AJINE_ALBUM_ARENA_SYNC_HELD",String(e.message).slice(0,80));}
  finally{running=false;}
 }
 const timer=setInterval(run,60_000);
 timer.unref?.();
 void run();
 return true;
}
