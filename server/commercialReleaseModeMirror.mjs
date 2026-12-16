// NFT Directus owns release_type. Mirror only into the matching existing
// Commercial player_manifests row; never create a second publication/record.
const NFT='https://directus-on-nft.onrender.com';
const COMMERCIAL='https://directus-otul.onrender.com';
const MODES=new Set(['pending','standard','arena']);

export async function reconcileCommercialReleaseModes({
 nftToken=process.env.AJINE_DIRECTUS_TOKEN,
 commercialToken=process.env.AJINE_COMMERCIAL_RELEASE_MIRROR_TOKEN,
 fetcher=fetch,
}={}){
 if(!nftToken||!commercialToken)throw Error('RELEASE_MIRROR_TOKENS_REQUIRED');
 const stats={scanned:0,updated:0,unchanged:0,held:0,recordsCreated:0};
 async function request(url,token,method='GET',body){
  const r=await fetcher(url,{method,headers:{Authorization:'Bearer '+token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('MIRROR_HTTP_'+r.status);
  const json=await r.json();
  return json?.data;
 }
 const seen=new Set();
 for(let page=1;page<=100;page++){
  const url=new URL('/items/AJINE_Album_Campaigns',NFT);
  url.search=new URLSearchParams({fields:'id,album_id,manifest_id,release_type,status,edition_locked,schedule_hold,release_type_locked',sort:'album_id',limit:'50',page:String(page)}).toString();
  const rows=await request(url,nftToken);
  if(!Array.isArray(rows))throw Error('MIRROR_INVALID_NFT_RESPONSE');
  for(const campaign of rows){
   stats.scanned++;
   try{
    if(!/^ALBUM-BETA-share_[0-9]+$/.test(campaign.album_id||'')||seen.has(campaign.album_id))throw Error('MIRROR_DUPLICATE_OR_INVALID_ALBUM');
    seen.add(campaign.album_id);
    if(!MODES.has(campaign.release_type)||!/^pub_[A-Za-z0-9]+$/.test(campaign.manifest_id||''))throw Error('MIRROR_INVALID_POLICY');
    const share=campaign.album_id.slice('ALBUM-BETA-'.length);
    const target=new URL('/items/player_manifests',COMMERCIAL);
    target.search=new URLSearchParams({'filter[share_id][_eq]':share,fields:'id,share_id,publishId,release_type,status_',limit:'2'}).toString();
    const matches=await request(target,commercialToken);
    if(!Array.isArray(matches)||matches.length!==1||matches[0].share_id!==share)throw Error('MIRROR_MISSING_OR_DUPLICATE_COMMERCIAL');
    const match=matches[0];
    if(match.publishId!==campaign.manifest_id)throw Error('MIRROR_PUBLICATION_MISMATCH');
    if(match.release_type===campaign.release_type){stats.unchanged++;continue;}
    // Do not change selected modes for live publications, sale-locked campaigns,
    // or albums with a scheduled/released campaign.
    if(typeof match.status_!=='string'||match.status_.toLowerCase()!=='holding'||campaign.status!=='draft'||campaign.schedule_hold!==true||
     campaign.edition_locked!==false||campaign.release_type_locked!==false)throw Error('MIRROR_RELEASE_LOCKED_OR_ACTIVE');
    if(!Number.isSafeInteger(Number(match.id))||Number(match.id)<1)throw Error('MIRROR_INVALID_RECORD_ID');
    await request(COMMERCIAL+'/items/player_manifests/'+encodeURIComponent(match.id),commercialToken,'PATCH',{release_type:campaign.release_type});
    const verified=await request(target,commercialToken);
    if(!Array.isArray(verified)||verified.length!==1||verified[0].id!==match.id||
     verified[0].publishId!==campaign.manifest_id||verified[0].release_type!==campaign.release_type)throw Error('MIRROR_READBACK_FAILED');
    stats.updated++;
   }catch(error){
    stats.held++;
    const reason=/^[A-Z_0-9]+$/.test(error?.message||'')?error.message:'MIRROR_UNAVAILABLE';
    console.warn('ALBUM_RELEASE_MIRROR_HELD',JSON.stringify({album_id:campaign?.album_id,reason}));
   }
  }
  if(rows.length<50)return stats;
 }
 throw Error('MIRROR_PAGE_LIMIT');
}

export function startCommercialReleaseModeMirror(){
 if(process.env.AJINE_ALBUM_RELEASE_MIRROR_ENABLED!=='true')return false;
 if(!process.env.AJINE_DIRECTUS_TOKEN||!process.env.AJINE_COMMERCIAL_RELEASE_MIRROR_TOKEN){
  console.warn('ALBUM_RELEASE_MIRROR_CONFIGURATION_MISSING');return false;
 }
 let running=false;
 async function run(){
  if(running)return;
  running=true;
  try{console.info('ALBUM_RELEASE_MIRROR',JSON.stringify(await reconcileCommercialReleaseModes()));}
  catch(error){console.warn('ALBUM_RELEASE_MIRROR_UNAVAILABLE',String(error.message).slice(0,90));}
  finally{running=false;}
 }
 const timer=setInterval(run,30000);timer.unref?.();void run();return true;
}
