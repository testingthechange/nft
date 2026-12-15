import {createHash} from 'node:crypto';
import {pairCollection1Artwork} from './collection1ArtworkPair.mjs';
const origin='https://directus-on-nft.onrender.com';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function readCollection1ArtworkPair({characterCode,token=process.env.AJINE_DIRECTUS_TOKEN,fetcher=fetch,customBackFileId=null,includeBytes=false}={}){
 if(typeof characterCode!=='string'||!characterCode.trim()||!token)throw Error('COLLECTION1_ARTWORK_REQUEST_INVALID');
 const get=async path=>{
  const r=await fetcher(origin+path,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('COLLECTION1_DIRECTUS_ARTWORK_READ_FAILED');
  return r;
 };
 const q=new URLSearchParams({fields:'character_code,character_name,description,artwork,custom_back_artwork,master_collection.collection_code','filter[character_code][_eq]':characterCode,'filter[master_collection][collection_code][_eq]':'STREET-PHARAOHS',limit:'2'});
 const rows=(await (await get('/items/AJINE_Characters?'+q)).json()).data;
 if(!Array.isArray(rows)||rows.length!==1||rows[0].character_code!==characterCode||rows[0].master_collection?.collection_code!=='STREET-PHARAOHS')throw Error('COLLECTION1_CHARACTER_NOT_EXACT');
 const c=rows[0];
 const readAsset=async id=>{
  if(typeof id!=='string'||!uuid.test(id))throw Error('COLLECTION1_ARTWORK_FILE_REQUIRED');
  const r=await get('/assets/'+id);
  if(!r.headers.get('content-type')?.startsWith('image/'))throw Error('COLLECTION1_ARTWORK_NOT_IMAGE');
  const bytes=Buffer.from(await r.arrayBuffer());
  if(!bytes.length||bytes.length>20*1024*1024)throw Error('COLLECTION1_ARTWORK_SIZE_INVALID');
  return {bytes,ref:'directus-file:'+id,sha:createHash('sha256').update(bytes).digest('hex')};
 };
 const front=await readAsset(c.artwork);
 const backId=c.custom_back_artwork??customBackFileId;
 const back=backId===null?null:await readAsset(backId);
 const artworkVersion=createHash('sha256').update(JSON.stringify([characterCode,c.character_name,c.description,front.sha,back?.sha??'generated-v1'])).digest('hex');
 const pair=pairCollection1Artwork({collectionCode:'STREET-PHARAOHS',characterCode,characterName:c.character_name,description:c.description,frontArtwork:front.ref,frontSha256:front.sha,customBackArtwork:back?.ref,customBackSha256:back?.sha,artworkVersion});
 return includeBytes?{pair,frontBytes:front.bytes,backBytes:back?.bytes??Buffer.from(pair.backArtwork)}:pair;
}
