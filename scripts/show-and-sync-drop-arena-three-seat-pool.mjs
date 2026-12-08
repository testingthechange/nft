// Fix the existing held three-seat Drop Arena. Dry-run by default.
// This operation exposes the already-existing Current Pool Size field, sets it to 3,
// and synchronizes the one matching Commercial Arena room. It never activates sales.
const nftOrigin='https://directus-on-nft.onrender.com';
const commercialOrigin='https://directus-otul.onrender.com';
const album='ALBUM-BETA-share_736487', manifest='pub_98becede69f6';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(arg=>arg!=='--apply'))throw Error('INVALID_ARGUMENT');
if(apply&&process.env.AJINE_CONFIRM_THREE_SEAT_POOL!=='YES')throw Error('CONFIRMATION_REQUIRED');
const nftToken=process.env.AJINE_DIRECTUS_TOKEN;
// Existing Arena write token can replace a separate Commercial administrator token.
// Its Directus policy must still permit reading and updating this one room.
const commercialToken=process.env.AJINE_COMMERCIAL_DIRECTUS_ADMIN_TOKEN||process.env.AJINE_COMMERCIAL_ARENA_TOKEN;
if(!nftToken||!commercialToken)throw Error('DIRECTUS_ADMIN_TOKENS_REQUIRED');
async function request(origin,token,path,method='GET',payload){
 const res=await fetch(origin+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/json','Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(18000),...(payload?{body:JSON.stringify(payload)}:{})});
 if(!res.ok)throw Error(method+' '+path+' HTTP_'+res.status);
 return (await res.json()).data;
}
const readN=(path)=>request(nftOrigin,nftToken,path),readC=(path)=>request(commercialOrigin,commercialToken,path);
const npath='/items/AJINE_Album_Campaigns/5',cpath='/items/AJINE_Album_Arena_Rooms/1';
const campaign=await readN(npath),room=await readC(cpath);
const meta=await readN('/fields/AJINE_Album_Campaigns/current_pool_size');
if(campaign?.id!==5||campaign.album_id!==album||campaign.manifest_id!==manifest||campaign.release_type!=='arena')throw Error('NFT_CAMPAIGN_IDENTITY_MISMATCH');
if(room?.id!==1||room.album_id!==album||room.manifest_id!==manifest||room.release_type!=='arena')throw Error('COMMERCIAL_ROOM_IDENTITY_MISMATCH');
if(campaign.status!=='draft'||campaign.schedule_hold!==true||campaign.edition_locked!==false||campaign.release_type_locked!==false)throw Error('RELEASE_NOT_HELD');
if(campaign.initial_pool_size!==3||campaign.campaign_ceiling!==3||campaign.first_copy_number!==1||campaign.last_copy_number!==3||campaign.prepaid_price_cents!==5000||campaign.expansion_enabled!==false)throw Error('THREE_SEAT_TERMS_MISMATCH');
if(![3,500].includes(campaign.current_pool_size)||![3,500].includes(room.current_pool_size)||![3,500].includes(room.initial_pool_size)||![3,500].includes(room.campaign_ceiling))throw Error('UNEXPECTED_POOL_VALUES');
if(meta?.field!=='current_pool_size'||meta.type!=='integer'||meta.meta?.interface!=='input')throw Error('CURRENT_POOL_FIELD_CONFLICT');
console.log(JSON.stringify({mode:apply?'apply':'dry-run',album,manifest,currentNft:campaign.current_pool_size,currentCommercial:room.current_pool_size,target:3,releaseUnchanged:true,checkoutUnchanged:true}));
if(!apply)process.exit(0);
await request(nftOrigin,nftToken,'/fields/AJINE_Album_Campaigns/current_pool_size','PATCH',{meta:{interface:'input',readonly:false,hidden:false,sort:(meta.meta?.sort??50),note:'Current number of Arena seats. Must be between Initial Pool Size and Campaign Ceiling; set to 3 for the three-seat test.'}});
const visible=await readN('/fields/AJINE_Album_Campaigns/current_pool_size');
if(visible.meta?.hidden===true||visible.meta?.readonly===true)throw Error('FIELD_STILL_HIDDEN_OR_READONLY');
if(campaign.current_pool_size!==3)await request(nftOrigin,nftToken,npath,'PATCH',{current_pool_size:3});
const verifiedN=await readN(npath);
if(verifiedN.album_id!==album||verifiedN.manifest_id!==manifest||verifiedN.current_pool_size!==3||verifiedN.campaign_ceiling!==3||verifiedN.status!=='draft'||verifiedN.schedule_hold!==true)throw Error('NFT_READBACK_FAILED');
// Commercial projection: update the matching existing room ONLY.
if(room.initial_pool_size!==3||room.current_pool_size!==3||room.campaign_ceiling!==3)
 await request(commercialOrigin,commercialToken,cpath,'PATCH',{initial_pool_size:3,current_pool_size:3,campaign_ceiling:3});
const verifiedC=await readC(cpath);
if(verifiedC.album_id!==album||verifiedC.manifest_id!==manifest||verifiedC.initial_pool_size!==3||verifiedC.current_pool_size!==3||verifiedC.campaign_ceiling!==3)throw Error('COMMERCIAL_READBACK_FAILED');
console.log(JSON.stringify({status:'VERIFIED',nftPool:verifiedN.current_pool_size,commercialPool:verifiedC.current_pool_size,fieldVisible:true,releaseUnchanged:true,checkoutUnchanged:true}));
