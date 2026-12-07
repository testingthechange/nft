import {readAlbumReleasePolicy} from './albumReleasePolicyRead.mjs';
export async function reconcileAlbumReleaseProfiles({nftToken=process.env.AJINE_DIRECTUS_TOKEN,commercialToken=process.env.AJINE_COMMERCIAL_ARENA_TOKEN,fetcher=fetch}={}){
 if(!nftToken||!commercialToken)throw Error('SYNC_CONFIGURATION_REQUIRED');
 async function read(url,token){const r=await fetcher(url.href,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('SYNC_HTTP_'+r.status);const rows=(await r.json()).data;if(!Array.isArray(rows))throw Error('SYNC_INVALID_RESPONSE');return rows;}
 const out={checked:0,confirmed:0,held:0,readOnly:true,activationChanged:false};
 const seen=new Set();
 for(let page=1;page<=100;page++){
  const url=new URL('/items/AJINE_Album_Campaigns','https://directus-on-nft.onrender.com');
  url.search=new URLSearchParams({fields:'album_id,manifest_id,release_type',sort:'album_id',limit:'50',page:String(page)}).toString();
  const rows=await read(url,nftToken);
  for(const row of rows){
   out.checked++;
   try{
    if(!/^ALBUM-BETA-share_[0-9]+$/.test(row.album_id)||seen.has(row.album_id))throw Error('INVALID_IDENTITY');
    seen.add(row.album_id);
    const policy=await readAlbumReleasePolicy(row.album_id.slice('ALBUM-BETA-'.length),{token:nftToken,fetcher});
    if(policy.manifest_id!==row.manifest_id)throw Error('MANIFEST_CHANGED');
    const packet={album_id:policy.album_id,manifest_id:policy.manifest_id,release_type:policy.release_type};
    const target=new URL('/items/AJINE_Album_Arena_Rooms','https://directus-otul.onrender.com');
    target.search=new URLSearchParams({'filter[album_id][_eq]':packet.album_id,fields:'album_id',limit:'1'}).toString();
    await read(target,commercialToken);
    out.confirmed++;
    console.info('ALBUM_RELEASE_JSON_PROBE_CONFIRMED',JSON.stringify({...packet,readOnly:true,activationChanged:false}));
   }catch{out.held++;}
  }
  if(rows.length<50)return out;
 }
 throw Error('SYNC_PAGE_LIMIT');
}
export function startAlbumReleaseOutboundSync(){
 if(process.env.AJINE_ALBUM_RELEASE_OUTBOUND_PROBE_ENABLED!=='true')return false;
 let running=false;
 async function run(){if(running)return;running=true;try{console.info('ALBUM_RELEASE_OUTBOUND_PROBE',JSON.stringify(await reconcileAlbumReleaseProfiles()));}catch{console.warn('ALBUM_RELEASE_OUTBOUND_PROBE_HELD');}finally{running=false;}}
 const timer=setInterval(run,30000);timer.unref?.();void run();return true;
}
