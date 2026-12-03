// Private customer vault. Neither Clerk identifiers nor issuer are stored in plaintext.
import {randomUUID,randomBytes,createCipheriv,createDecipheriv,createHmac,hkdfSync} from 'node:crypto';
const BASE='https://directus-on-nft.onrender.com/items/Owners_Accounts';
const ID=/^user_[A-Za-z0-9]+$/;
const OWN=/^AJINE-CUSTOMER-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function config(env){
 if(!/^[a-fA-F0-9]{64}$/.test(env.AJINE_CUSTOMER_REGISTRY_KEY||''))throw Error('CUSTOMER_KEY_MISSING');
 if(typeof env.AJINE_DIRECTUS_TOKEN!=='string'||env.AJINE_DIRECTUS_TOKEN.length<8)throw Error('CUSTOMER_DIRECTUS_NOT_CONFIGURED');
 if(typeof env.AJINE_CUSTOMER_CLERK_ISSUER!=='string'||!/^https:\/\/[a-zA-Z0-9.-]+\/?$/.test(env.AJINE_CUSTOMER_CLERK_ISSUER))throw Error('CUSTOMER_ISSUER_NOT_CONFIGURED');
 const root=Buffer.from(env.AJINE_CUSTOMER_REGISTRY_KEY,'hex');
 return {encryption:Buffer.from(hkdfSync('sha256',root,Buffer.from('AJINE-CUSTOMER-v1'),Buffer.from('aes256gcm'),32)),
 lookup:Buffer.from(hkdfSync('sha256',root,Buffer.from('AJINE-CUSTOMER-v1'),Buffer.from('hmacsha256'),32)),
 token:env.AJINE_DIRECTUS_TOKEN,issuer:env.AJINE_CUSTOMER_CLERK_ISSUER};
}
function profileFields(customer,c,env) {
 const present=customer?.registered_email!==undefined||customer?.registered_name!==undefined;
 if(!present)return null;
 const email=customer.registered_email;
 const name=customer.registered_name;
 if(typeof email!=='string'||email.length>254||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)||
    email!==email.trim().toLowerCase()||
    typeof name!=='string'||name.trim().length<2||name.trim().length>120)
    throw Error('CUSTOMER_PROFILE_INVALID');
 const emailKey=Buffer.from(hkdfSync('sha256',Buffer.from(env.AJINE_CUSTOMER_REGISTRY_KEY,'hex'),
  Buffer.from('AJINE-CUSTOMER-v1'),Buffer.from('customer-email-hmac-v1'),32));
 return {email,name:name.trim().replace(/\s+/g,' '),
    index:'e1_'+createHmac('sha256',emailKey).update(email,'utf8').digest('hex')};
}
function lookup(identity,key){
 return 'c1_'+createHmac('sha256',key).update(identity.clerk_issuer+'\0'+identity.clerk_user_id,'utf8').digest('hex');
}
function aad(id,ownerLookup){return Buffer.from('AJINE-CUSTOMER-v1\0'+id+'\0'+ownerLookup,'utf8')}
function encrypt(identity,id,ownerLookup,key){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(aad(id,ownerLookup));
 const data=Buffer.concat([cipher.update(JSON.stringify(identity),'utf8'),cipher.final()]);
 return {version:1,alg:'AES-256-GCM',iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:data.toString('base64')};
}
function decrypt(envelope,id,ownerLookup,key){
 if(envelope?.version!==1||envelope?.alg!=='AES-256-GCM')throw Error('CUSTOMER_ENVELOPE_INVALID');
 const iv=Buffer.from(envelope.iv||'','base64'),tag=Buffer.from(envelope.tag||'','base64'),data=Buffer.from(envelope.ciphertext||'','base64');
 if(iv.length!==12||tag.length!==16||!data.length||data.length>4096)throw Error('CUSTOMER_ENVELOPE_INVALID');
 const decipher=createDecipheriv('aes-256-gcm',key,iv);
 decipher.setAAD(aad(id,ownerLookup));decipher.setAuthTag(tag);
 return JSON.parse(Buffer.concat([decipher.update(data),decipher.final()]).toString('utf8'));
}
export async function registerEncryptedCustomer(record,{env=process.env,request=fetch}={}){
 const c=config(env),identity=record?.customer;
 if(!ID.test(identity?.clerk_user_id||'')||identity.clerk_user_id!==record.registered_owner_id||
    identity.clerk_issuer!==c.issuer||!Number.isFinite(Date.parse(record.registration_date||'')))throw Error('CUSTOMER_REGISTRATION_INVALID');
 const ownerLookup=lookup(identity,c.lookup);
 const headers={Authorization:'Bearer '+c.token,'Content-Type':'application/json'};
 const params=new URLSearchParams({'filter[customer_identity_lookup][_eq]':ownerLookup,fields:'id,ajine_customer_id,customer_identity_lookup,customer_encrypted_payload,customer_email_lookup',limit:'2'});
 async function readback(){
  const r=await request(BASE+'?'+params,{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('CUSTOMER_READBACK_UNAVAILABLE');
  const rows=(await r.json()).data;
  if(!Array.isArray(rows)||rows.length>1)throw Error('CUSTOMER_RECORD_AMBIGUOUS');
  const row=rows[0];
  if(!row)return null;
  if(!OWN.test(row.ajine_customer_id||'')||row.customer_identity_lookup!==ownerLookup)throw Error('CUSTOMER_REFERENCE_INVALID');
  const existing=decrypt(row.customer_encrypted_payload,row.ajine_customer_id,ownerLookup,c.encryption);
  if(existing?.clerk_user_id!==identity.clerk_user_id||existing?.clerk_issuer!==identity.clerk_issuer||!Number.isFinite(Date.parse(existing.first_seen_at||'')))throw Error('CUSTOMER_IDENTITY_CONFLICT');
  return {row,existing};
 }
 const profile=profileFields(identity,c,env);
 const pipeline3=identity.profile_source==='verified_clerk_pipeline3';
 const extra=pipeline3?{registered_first_name:identity.registered_first_name,registered_last_name:identity.registered_last_name,registered_profile_source:'verified_clerk_pipeline3'}:{};
 const matchesExtra=existing=>!pipeline3||(existing.registered_first_name===extra.registered_first_name&&existing.registered_last_name===extra.registered_last_name&&existing.registered_profile_source===extra.registered_profile_source);
 if(pipeline3&&(!profile||![extra.registered_first_name,extra.registered_last_name].every(v=>typeof v==='string'&&v.trim()&&v.length<=120)))throw Error('CUSTOMER_PROFILE_INVALID');
 const found=await readback();
 if(found){
  if(!profile)return {stored:true,outcome:'existing'};
  if(found.row.customer_email_lookup && found.row.customer_email_lookup!==profile.index)
   throw Error('CUSTOMER_EMAIL_CONFLICT');
  if(found.existing.registered_email &&
    (found.existing.registered_email!==profile.email||found.existing.registered_name!==profile.name))
   throw Error('CUSTOMER_PROFILE_CONFLICT');
  if(found.existing.registered_email===profile.email&&found.existing.registered_name===profile.name &&
     found.row.customer_email_lookup===profile.index&&matchesExtra(found.existing))
   return {stored:true,outcome:'existing'};
  const update={customer_encrypted_payload:encrypt({
    ...found.existing,registered_email:profile.email,registered_name:profile.name,
    registered_profile_source:'verified_commercial_purchase',...extra},found.row.ajine_customer_id,ownerLookup,c.encryption),
    customer_email_lookup:profile.index};
  const patched=await request(BASE+'/'+encodeURIComponent(found.row.id),{
   method:'PATCH',headers,redirect:'error',
   body:JSON.stringify(update),signal:AbortSignal.timeout(10000)});
  if(!patched.ok)throw Error('CUSTOMER_PROFILE_WRITE_REJECTED');
  const verified=await readback();
  if(verified?.row.customer_email_lookup!==profile.index||
      verified?.existing.registered_email!==profile.email||
      verified?.existing.registered_name!==profile.name||!matchesExtra(verified.existing))
   throw Error('CUSTOMER_PROFILE_READBACK_FAILED');
  return {stored:true,outcome:'updated'};
 }
 const ajineId='AJINE-CUSTOMER-'+randomUUID();
 const body={ajine_customer_id:ajineId,customer_identity_lookup:ownerLookup,
    customer_encrypted_payload:encrypt({...identity,first_seen_at:new Date().toISOString(),
      ...(profile?{registered_email:profile.email,registered_name:profile.name,
       registered_profile_source:'verified_commercial_purchase',...extra}:{})},ajineId,ownerLookup,c.encryption),
    ...(profile?{customer_email_lookup:profile.index}:{}),
    account_status:'active',verification_status:'clerk_verified'};
 // One write, then authoritative readback. Unique lookup index handles races.
 let status;
 try{
  const r=await request(BASE,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});
  status=r.status;
 }catch{status=0}
 if(status!==0&&status!==200&&status!==201&&status!==409)throw Error('CUSTOMER_WRITE_REJECTED');
 const verified=await readback();
 if(!verified)throw Error('CUSTOMER_WRITE_NOT_CONFIRMED');
 if(pipeline3&&(verified.existing.registered_email!==profile.email||verified.existing.registered_name!==profile.name||verified.row.customer_email_lookup!==profile.index||!matchesExtra(verified.existing)))throw Error('CUSTOMER_PROFILE_READBACK_FAILED');
 return {stored:true,outcome:verified.row.ajine_customer_id===ajineId?'created':'existing'};
}

 // Server-only lookup for a future email challenge. Never expose this result
 // through an unauthenticated route; mailbox proof must precede name disclosure.
export async function resolveRegisteredSkinCustomer(email,{env=process.env,request=fetch}={}){
 const c=config(env);
 if(typeof email!=='string'||email.length>254)return null;
 const normalized=email.trim().toLowerCase();
 if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(normalized))return null;
 const index=profileFields({registered_email:normalized,registered_name:'Lookup'},c,env).index;
 const params=new URLSearchParams({'filter[customer_email_lookup][_eq]':index,fields:'ajine_customer_id,customer_identity_lookup,customer_encrypted_payload,customer_email_lookup,account_status',limit:'2'});
 const response=await request(BASE+'?'+params,{headers:{Authorization:'Bearer '+c.token},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('SKIN_REGISTRY_READ_FAILED');
 const rows=(await response.json()).data;
 if(!Array.isArray(rows)||rows.length>1)throw Error('SKIN_REGISTRY_AMBIGUOUS');
 if(!rows.length)return null;
 const row=rows[0];
 if(row.account_status!=='active'||row.customer_email_lookup!==index||!OWN.test(row.ajine_customer_id||'')||!/^c1_[a-f0-9]{64}$/.test(row.customer_identity_lookup||''))return null;
 const identity=decrypt(row.customer_encrypted_payload,row.ajine_customer_id,row.customer_identity_lookup,c.encryption);
 if(identity.registered_email!==normalized||identity.clerk_issuer!==c.issuer||!ID.test(identity.clerk_user_id||'')||lookup(identity,c.lookup)!==row.customer_identity_lookup||identity.registered_profile_source!=='verified_clerk_pipeline3')return null;
 if(![identity.registered_first_name,identity.registered_last_name].every(v=>typeof v==='string'&&v.trim()&&v.length<=120))return null;
 return {accountId:row.ajine_customer_id,email:normalized,firstName:identity.registered_first_name,lastName:identity.registered_last_name};
}


 // Private-only lookup for Directus ownership synchronization preflight.
 // Never expose the returned Clerk ID from a user-facing API.
export async function resolveLabClerkOwner(accountId,{env=process.env,request=fetch}={}){
 if(!OWN.test(accountId||''))throw Error('INVALID_ACCOUNT');
 const c=config(env);
 const params=new URLSearchParams({'filter[ajine_customer_id][_eq]':accountId,fields:'ajine_customer_id,customer_identity_lookup,customer_encrypted_payload,account_status',limit:'2'});
 const response=await request(BASE+'?'+params,{headers:{Authorization:'Bearer '+c.token},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('REGISTRY_UNAVAILABLE');
 const rows=(await response.json()).data;
 if(!Array.isArray(rows)||rows.length!==1||rows[0].account_status!=='active'||rows[0].ajine_customer_id!==accountId)throw Error('INVALID_RECIPIENT');
 const row=rows[0],identity=decrypt(row.customer_encrypted_payload,accountId,row.customer_identity_lookup,c.encryption);
 if(identity.clerk_issuer!==c.issuer||lookup(identity,c.lookup)!==row.customer_identity_lookup||identity.registered_profile_source!=='verified_clerk_pipeline3'||!ID.test(identity.clerk_user_id||''))throw Error('INVALID_IDENTITY');
 return identity.clerk_user_id;
}

export async function resolveLabRecipient(accountId,{env=process.env,request=fetch}={}){
 if(!OWN.test(accountId||''))throw Error('INVALID_ACCOUNT');
 const c=config(env);
 const params=new URLSearchParams({'filter[ajine_customer_id][_eq]':accountId,fields:'ajine_customer_id,customer_identity_lookup,customer_encrypted_payload,account_status',limit:'2'});
 const response=await request(BASE+'?'+params,{headers:{Authorization:'Bearer '+c.token},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('REGISTRY_UNAVAILABLE');
 const rows=(await response.json()).data;
 if(!Array.isArray(rows)||rows.length!==1||rows[0].account_status!=='active'||rows[0].ajine_customer_id!==accountId)throw Error('INVALID_RECIPIENT');
 const row=rows[0],identity=decrypt(row.customer_encrypted_payload,accountId,row.customer_identity_lookup,c.encryption);
 if(identity.clerk_issuer!==c.issuer||lookup(identity,c.lookup)!==row.customer_identity_lookup||identity.registered_profile_source!=='verified_clerk_pipeline3'||!ID.test(identity.clerk_user_id||''))throw Error('INVALID_IDENTITY');
 const email=identity.registered_email;
 if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw Error('INVALID_EMAIL');
 return {accountId,email};
}
