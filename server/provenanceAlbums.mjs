// Pipeline 4 only: read existing purchase/copy records, never mutate ownership.
import {createHmac,createDecipheriv,hkdfSync} from 'node:crypto';
import {withMarketplaceDatabase} from './marketplacePersistence.mjs';
import {provenanceProfile} from './provenanceIdentity.mjs';
import {readVerifiedBlockRadiusManifest} from './nftBetaMetadataEndpoint.mjs';
const base='https://directus-on-nft.onrender.com';
const fields=['registration_id','album_id','album_copy_number','registered_owner_id','purchase_transaction_id','registration_date'];
const fail=()=>{throw Error('ALBUM_READBACK_UNAVAILABLE');};
export async function readProvenanceAlbums(token,{env=process.env,request=fetch,profile=provenanceProfile,labCollection=false}={}){
 const p=await profile(token,{internal:true});
 if(p.status!==200)return {status:p.status};
 if(typeof p.accountId!=='string'||typeof p.email!=='string'||![env.AJINE_PROVENANCE_TEST_EMAIL,env.AJINE_PROVENANCE_TEST_EMAIL_2].filter(Boolean).map(v=>v.trim().toLowerCase()).filter(Boolean).includes(p.email.trim().toLowerCase()))return {status:403};
 if(!/^[a-f0-9]{64}$/i.test(env.AJINE_CUSTOMER_REGISTRY_KEY||'')||!env.AJINE_DIRECTUS_TOKEN||!env.AJINE_CUSTOMER_CLERK_ISSUER)fail();
 const key=purpose=>Buffer.from(hkdfSync('sha256',Buffer.from(env.AJINE_CUSTOMER_REGISTRY_KEY,'hex'),Buffer.from('AJINE-CUSTOMER-v1'),Buffer.from(purpose),32));
 const hmac=(purpose,value)=>createHmac('sha256',key(purpose)).update(value).digest('hex');
 const index='e1_'+hmac('customer-email-hmac-v1',p.email);
 async function read(collection,params){
  const url=new URL('/items/'+collection,base);url.search=new URLSearchParams(params);
  const r=await request(url,{method:'GET',headers:{Authorization:'Bearer '+env.AJINE_DIRECTUS_TOKEN},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)fail();const rows=(await r.json()).data;if(!Array.isArray(rows))fail();return rows;
 }
 const rows=await read('Owners_Accounts',{'filter[ajine_customer_id][_eq]':p.accountId,'filter[customer_email_lookup][_eq]':index,fields:'ajine_customer_id,customer_identity_lookup,customer_encrypted_payload,customer_email_lookup,account_status',limit:'2'});
 if(rows.length!==1)fail();
 const row=rows[0],e=row.customer_encrypted_payload;
 if(row.ajine_customer_id!==p.accountId||row.account_status!=='active'||row.customer_email_lookup!==index||!/^AJINE-CUSTOMER-[a-f0-9-]{36}$/.test(row.ajine_customer_id)||!/^c1_[a-f0-9]{64}$/.test(row.customer_identity_lookup)||e?.version!==1||e.alg!=='AES-256-GCM')fail();
 const iv=Buffer.from(e.iv||'','base64'),tag=Buffer.from(e.tag||'','base64'),data=Buffer.from(e.ciphertext||'','base64');
 if(iv.length!==12||tag.length!==16||!data.length||data.length>4096)fail();
 const d=createDecipheriv('aes-256-gcm',key('aes256gcm'),iv);
 d.setAAD(Buffer.from('AJINE-CUSTOMER-v1\0'+row.ajine_customer_id+'\0'+row.customer_identity_lookup));d.setAuthTag(tag);
 const identity=JSON.parse(Buffer.concat([d.update(data),d.final()]).toString('utf8'));
 const owner=identity.clerk_user_id;
 if(!/^user_[A-Za-z0-9]+$/.test(owner)||identity.clerk_issuer!==env.AJINE_CUSTOMER_CLERK_ISSUER||identity.registered_email!==p.email||identity.registered_profile_source!=='verified_clerk_pipeline3'||row.customer_identity_lookup!=='c1_'+hmac('hmacsha256',identity.clerk_issuer+'\0'+owner))fail();
 const albums=[];const seen=new Set();
 for(let page=1;page<=20;page++){
  const batch=await read('Abum_Registration',{'filter[registered_owner_id][_eq]':owner,fields:fields.join(','),sort:'registration_id',limit:'100',page:String(page)});
  if(batch.length>100)fail();
  for(const r of batch){
   if(r.registered_owner_id!==owner||!fields.every(f=>Object.hasOwn(r,f)&&r[f]!==null&&r[f]!==undefined&&String(r[f]).trim())||seen.has(String(r.registration_id)))fail();
   seen.add(String(r.registration_id));
   albums.push({registrationId:r.registration_id,albumId:r.album_id,copyNumber:r.album_copy_number,purchaseTransactionId:r.purchase_transaction_id,registrationDate:r.registration_date});
  }
  if(batch.length<100){
   if(labCollection){
    const transfers=await withMarketplaceDatabase(async db=>(await db.query(`SELECT l.registration_id,l.album_id,l.copy_number,l.seller_id=$1 AS outgoing,b.held_at,b.released_at FROM ajine_private.skin_lab_listings l JOIN ajine_private.skin_lab_bids b ON b.listing_id=l.id WHERE b.status='accepted' AND b.held_at IS NOT NULL AND l.registration_id IS NOT NULL AND (l.seller_id=$1 OR b.buyer_id=$1)`,[p.accountId])).rows);
    for(const t of transfers){
     const i=albums.findIndex(a=>String(a.registrationId)===t.registration_id);
     // A held seller copy leaves the available collection; the queue retains it.
     // Buyer collection receives it only after the seller's final release.
     if(t.outgoing){if(i>=0)albums.splice(i,1);}
     else if(t.released_at && i<0)albums.push({registrationId:t.registration_id,albumId:t.album_id,copyNumber:t.copy_number,registrationDate:t.released_at,labTransferred:true});
    }
   }
   if(albums.some(a=>a.albumId==='ALBUM-BETA-share_475784')){
    try{
     const manifest=await readVerifiedBlockRadiusManifest({fetcher:request,env});
     for(const a of albums)if(a.albumId==='ALBUM-BETA-'+manifest.shareId)Object.assign(a,{albumTitle:manifest.albumTitle,artist:manifest.artist,coverUrl:manifest.coverUrl});
    }catch{ /* Preserve verified purchase records if published artwork is unavailable. */ }
   }
   return {status:200,albums};
  }
 }
 fail();
}
