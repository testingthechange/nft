import {createHash} from 'node:crypto';
// Independent artwork return; never invokes Pipeline 1 or modifies ownership.
export function buildAlbumBackReturn(row){
 if(row?.status!=='registered'||!(/^[1-9][0-9]*$/).test(row.registration_id??'')||
 !/^ALBUM-BETA-share_[0-9]+$/.test(row.album_id??'')||!/^COPY-BETA-[1-9][0-9]*$/.test(row.copy_number??'')||
 typeof row.back_artwork!=='string'||Buffer.byteLength(row.back_artwork)>500000||
 createHash('sha256').update(row.back_artwork).digest('hex')!==row.artwork_sha256)throw Error('REGISTERED_ARTWORK_REQUIRED');
 const fields=['registration_id','album_id','copy_number','edition','rarity','rules_version','design_template','background_color_hex','artwork_sha256','back_artwork'];
 for(const k of fields)if(typeof row[k]!=='string'||!row[k].trim())throw Error('ARTWORK_FIELD_REQUIRED');
 return {schemaVersion:'ajine.album-back-return.v1',...Object.fromEntries(fields.map(k=>[k,row[k]]))};
}
export async function deliverAlbumBackReturn(row,{env=process.env,fetcher=fetch}={}){
 const token=env.AJINE_ALBUM_BACK_RETURN_TOKEN;
 if(typeof token!=='string'||token.length<32)throw Error('ALBUM_BACK_RETURN_TOKEN_REQUIRED');
 const payload=buildAlbumBackReturn(row);
 const response=await fetcher('https://stripe-beta.onrender.com/api/registration/album-back/return',{
 method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
 if(!response.ok)throw Error('ALBUM_BACK_RETURN_HTTP_'+response.status);
 const data=await response.json();
 if(data?.ok!==true||data.stored!==true||data.registrationMatched!==true||data.artwork_sha256!==payload.artwork_sha256)throw Error('ALBUM_BACK_RETURN_UNCONFIRMED');
 return {stored:true,registrationMatched:true,artwork_sha256:payload.artwork_sha256};
}
