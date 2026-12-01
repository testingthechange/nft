// NFT Skin App verified-contact registry. No Third Party / Clerk runtime access.
// Called ONLY after an NFT-owned, server-verified, consumed PIN challenge.
// The supplied verifier must derive the actual accountId and email from its
// server-side challenge record; never accept them from the browser as proof.
import {createCipheriv,createDecipheriv,randomBytes,hkdfSync} from 'node:crypto';
const BASE='https://directus-on-nft.onrender.com/items/Owners_Accounts';
const ID=/^AJINE-CUSTOMER-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
function normalizeEmail(email){
 if(typeof email!=='string'||email.length>254||!EMAIL.test(email.trim()))throw Error('CONTACT_EMAIL_INVALID');
 return email.trim().toLowerCase();
}
function config(env){
 const hex=env.AJINE_CUSTOMER_REGISTRY_KEY||'';
 if(!/^[0-9a-f]{64}$/i.test(hex)||!env.AJINE_DIRECTUS_TOKEN)
  throw Error('CONTACT_VAULT_CONFIG_MISSING');
 const key=Buffer.from(hkdfSync('sha256',Buffer.from(hex,'hex'),
   Buffer.from('AJINE-CUSTOMER-v1'),Buffer.from('aes256gcm'),32));
 return {key,headers:{Authorization:'Bearer '+env.AJINE_DIRECTUS_TOKEN,
  'Content-Type':'application/json'}};
}
function aad(id,lookup){return Buffer.from('AJINE-CUSTOMER-v1\0'+id+'\0'+lookup,'utf8');}
function decrypt(envelope,id,lookup,key){
 if(envelope?.version!==1||envelope.alg!=='AES-256-GCM')throw Error('CONTACT_ENVELOPE_INVALID');
 const iv=Buffer.from(envelope.iv||'','base64'),tag=Buffer.from(envelope.tag||'','base64');
 const data=Buffer.from(envelope.ciphertext||'','base64');
 if(iv.length!==12||tag.length!==16||!data.length||data.length>4096)throw Error('CONTACT_ENVELOPE_INVALID');
 const d=createDecipheriv('aes-256-gcm',key,iv);
 d.setAAD(aad(id,lookup));d.setAuthTag(tag);
 return JSON.parse(Buffer.concat([d.update(data),d.final()]).toString('utf8'));
}
function encrypt(value,id,lookup,key){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);
 c.setAAD(aad(id,lookup));
 const data=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);
 return {version:1,alg:'AES-256-GCM',iv:iv.toString('base64'),
 tag:c.getAuthTag().toString('base64'),ciphertext:data.toString('base64')};
}
async function lookupCustomer(accountId,{env=process.env,request=fetch}={}){
 if(!ID.test(accountId||''))throw Error('CONTACT_ACCOUNT_INVALID');
 const c=config(env);
 const params=new URLSearchParams({
  'filter[ajine_customer_id][_eq]':accountId,
  fields:'id,ajine_customer_id,customer_identity_lookup,customer_encrypted_payload,account_status',
  limit:'2'
 });
 const response=await request(BASE+'?'+params,{method:'GET',headers:c.headers,
  redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('CONTACT_VAULT_READ_FAILED');
 const rows=(await response.json()).data;
 if(!Array.isArray(rows)||rows.length!==1)throw Error('CONTACT_ACCOUNT_NOT_FOUND');
 const row=rows[0];
 if(row.ajine_customer_id!==accountId||row.account_status!=='active'||
  typeof row.customer_identity_lookup!=='string'||!/^c1_[a-f0-9]{64}$/.test(row.customer_identity_lookup))
  throw Error('CONTACT_ACCOUNT_NOT_ELIGIBLE');
 const identity=decrypt(row.customer_encrypted_payload,accountId,row.customer_identity_lookup,c.key);
 if(!identity.clerk_user_id||!identity.clerk_issuer||!identity.first_seen_at)
  throw Error('CONTACT_IDENTITY_INVALID');
 return {row,identity,c};
}
export async function saveEmailAfterVerifiedSkinPin({
 challengeReceipt,consumeVerifiedChallenge,env=process.env,request=fetch
}={}){
 if(typeof consumeVerifiedChallenge!=='function')throw Error('NFT_PIN_VERIFIER_REQUIRED');
 // Trusted verifier must atomically consume the single-use code and resolve
 // the customer record: no client-controlled accountId/verification flags.
 const verified=await consumeVerifiedChallenge(challengeReceipt);
 if(verified?.issuer!=='ajine_nft_pin'||verified?.pinVerified!==true||
  !ID.test(verified.accountId||''))throw Error('NFT_PIN_NOT_VERIFIED');
 const email=normalizeEmail(verified.email);
 const {row,identity,c}=await lookupCustomer(verified.accountId,{env,request});
 if(identity.marketplace_contact_email){
  if(identity.marketplace_contact_email!==email||identity.marketplace_contact_verified!==true)
   throw Error('CONTACT_ALREADY_BOUND_TO_OTHER_EMAIL');
  return {stored:true,outcome:'already_verified',accountId:verified.accountId};
 }
 const updated=encrypt({...identity,marketplace_contact_email:email,
  marketplace_contact_verified:true,marketplace_contact_source:'nft_skin_app_pin',
  marketplace_contact_verified_at:new Date().toISOString()},
  verified.accountId,row.customer_identity_lookup,c.key);
 const response=await request(BASE+'/'+encodeURIComponent(row.id),{
  method:'PATCH',headers:c.headers,redirect:'error',
  body:JSON.stringify({customer_encrypted_payload:updated}),signal:AbortSignal.timeout(10000)
 });
 if(!response.ok)throw Error('CONTACT_VAULT_SAVE_FAILED');
 const check=await lookupCustomer(verified.accountId,{env,request});
 if(check.identity.marketplace_contact_email!==email||
  check.identity.marketplace_contact_verified!==true||
  check.identity.marketplace_contact_source!=='nft_skin_app_pin')
  throw Error('CONTACT_VAULT_READBACK_FAILED');
 return {stored:true,outcome:'verified_contact_saved',accountId:verified.accountId};
}
// Intended as #175's resolveVerifiedRecipient dependency, on the NFT server.
// Never returns addresses to browsers; only the private outbox worker calls it.
export async function resolveNftMarketplaceRecipient(accountId,{env=process.env,request=fetch}={}){
 const {identity}=await lookupCustomer(accountId,{env,request});
 if(identity.marketplace_contact_verified!==true||
  identity.marketplace_contact_source!=='nft_skin_app_pin')
  throw Error('CONTACT_NOT_VERIFIED_IN_SKIN_APP');
 return {accountId,email:normalizeEmail(identity.marketplace_contact_email),emailVerified:true};
}
