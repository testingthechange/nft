import {createHash} from 'node:crypto';

// Server-only persistence adapter. Caller must independently verify registration.
export async function storeAlbumBack({verifiedRegistration,preview},{token,fetcher=fetch}={}){
 if(!token)throw Error('DIRECTUS_TOKEN_REQUIRED');
 const identity=verifiedRegistration?.record;
 const r=preview?.record;
 if(verifiedRegistration?.verified!==true||!identity||!r||preview.previewOnly!==true||preview.stored!==false||preview.minted!==false)throw Error('VERIFIED_ARTWORK_REQUIRED');
 if(String(identity.registration_id)!==r.registration_id||identity.album_id!==r.album_id||identity.album_copy_number!==r.copy_number)throw Error('REGISTRATION_IDENTITY_MISMATCH');
 const hash=s=>createHash('sha256').update(s).digest('hex');
 if(typeof preview.svg!=='string'||hash(preview.svg)!==r.artwork_sha256)throw Error('ARTWORK_HASH_MISMATCH');
 const base='https://directus-on-nft.onrender.com/items/Album_Back_Registry';
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const url=new URL(base);
 url.searchParams.set('filter[registration_id][_eq]',r.registration_id);
 url.searchParams.set('limit','2');
 async function read(){
  const res=await fetcher(url,{headers,redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!res.ok)throw Error('REGISTRY_READ_HTTP_'+res.status);
  const rows=(await res.json()).data;
  if(!Array.isArray(rows)||rows.length>1)throw Error('REGISTRY_AMBIGUOUS');
  if(!rows.length)return null;
  const old=rows[0];
  if(old.registration_id!==r.registration_id||old.album_id!==r.album_id||old.copy_number!==r.copy_number||old.status!=='registered'||typeof old.back_artwork!=='string'||hash(old.back_artwork)!==old.artwork_sha256)throw Error('REGISTRY_INTEGRITY_ERROR');
  return old;
 }
 const existing=await read();
 if(existing)return {stored:true,created:false,record:existing};
 const fields=['registration_id','album_id','copy_number','manifest_id','rules_version','edition','rarity','background_color_name','background_color_hex','text_color_hex','design_template','artwork_sha256'];
 const body=Object.fromEntries(fields.map(k=>[k,r[k]]));
 Object.assign(body,{back_artwork:preview.svg,generated_at:new Date().toISOString(),status:'registered'});
 const res=await fetcher(base,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(30000),body:JSON.stringify(body)});
 const saved=await read();
 if(!saved)throw Error('REGISTRY_WRITE_UNCONFIRMED_HTTP_'+res.status);
 return {stored:true,created:res.ok,record:saved};
}
