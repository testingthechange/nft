import {pushCommercialArena} from './albumArenaCommercialProjection.mjs';
import {readAlbumReleasePolicy} from './albumReleasePolicyRead.mjs';
export async function reconcileAlbumReleaseProfiles({nftToken=process.env.AJINE_DIRECTUS_TOKEN,commercialToken=process.env.AJINE_COMMERCIAL_ARENA_TOKEN,fetcher=fetch,writeEnabled=process.env.AJINE_ALBUM_ARENA_OUTBOUND_WRITE_ENABLED==='true'}={}){
 if(!nftToken||!commercialToken)throw Error('SYNC_CONFIGURATION_REQUIRED');
 async function read(url,token){const r=await fetcher(url.href,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('SYNC_HTTP_'+r.status);const rows=(await r.json()).data;if(!Array.isArray(rows))throw Error('SYNC_INVALID_RESPONSE');return rows;}
 const out={checked:0,confirmed:0,held:0,readOnly:!writeEnabled,stored:0,activationChanged:false};
 const seen=new Set();
 for(let page=1;page<=100;page++){
  const url=new URL('/items/AJINE_Album_Campaigns','https://directus-on-nft.onrender.com');
  url.search=new URLSearchParams({fields:writeEnabled?'id,album_id,manifest_id,release_type,album_title,artist_name,manifest_url,source_artwork_url,initial_pool_size,current_pool_size,campaign_ceiling,schedule_hold,status':'album_id,manifest_id,release_type',sort:'album_id',limit:'50',page:String(page)}).toString();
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
    if(writeEnabled && policy.release_type==='arena'){
     if(row.release_type!=='arena'||row.schedule_hold!==true||row.status!=='draft')throw Error('DRAFT_HOLD_REQUIRED');
     const result=await pushCommercialArena(row,{token:commercialToken,fetcher});
     if(!result.stored)throw Error('DELIVERY_NOT_CONFIRMED');
     out.stored++;
     console.info('ALBUM_ARENA_JSON_STORED',JSON.stringify({album_id:packet.album_id,manifest_id:packet.manifest_id,activationChanged:false}));
    }
    out.confirmed++;
    console.info('ALBUM_RELEASE_JSON_PROBE_CONFIRMED',JSON.stringify({...packet,readOnly:true,activationChanged:false}));
   }catch(e){out.held++;console.warn('ALBUM_RELEASE_ROW_HELD',JSON.stringify({album_id:row.album_id,reason:/^[A-Z_0-9]+$/.test(e.message)?e.message:'SYNC_FAILED'}));}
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
