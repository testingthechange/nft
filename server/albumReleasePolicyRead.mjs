import {projectAlbumReleasePolicy} from './albumReleasePolicy.mjs';
export async function readAlbumReleasePolicy(share,{token,fetcher=fetch}={}){
 if(!/^share_[0-9]+$/.test(share||''))throw Error('INVALID_SHARE');
 if(!token)throw Error('DIRECTUS_TOKEN_REQUIRED');
 const albumId='ALBUM-BETA-'+share;
 const url=new URL('/items/AJINE_Album_Campaigns','https://directus-on-nft.onrender.com');
 url.search=new URLSearchParams({'filter[album_id][_eq]':albumId,fields:'album_id,manifest_id,release_type',limit:'2'}).toString();
 const r=await fetcher(url.href,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('RELEASE_PROFILE_HTTP_'+r.status);
 const rows=(await r.json()).data;
 if(!Array.isArray(rows)||rows.length!==1||rows[0]?.album_id!==albumId)throw Error('RELEASE_PROFILE_UNAVAILABLE');
 const row=rows[0];
 if(typeof row.manifest_id!=='string'||!row.manifest_id.trim()||!Object.hasOwn(row,'release_type'))throw Error('RELEASE_PROFILE_INCOMPLETE');
 return {...projectAlbumReleasePolicy(row),manifest_id:row.manifest_id,readOnly:true,purchaseAuthorized:false};
}
