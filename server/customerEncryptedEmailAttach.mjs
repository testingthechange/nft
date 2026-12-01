// Add-on to the existing NFT encrypted customer vault.
// This updater does not create customers or change purchase registration paths.
import {createHmac,createCipheriv,createDecipheriv,randomBytes,hkdfSync} from 'node:crypto';
import {verifyCustomerEmailFile} from './customerVerifiedEmailFile.mjs';
const BASE='https://directus-on-nft.onrender.com/items/Owners_Accounts';
const MAIL=/^[^\s@<>]{1,64}@[^\s@<>]{1,189}\.[^\s@<>]{2,}$/;
const ID=/^AJINE-CUSTOMER-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function keys(env){
 const raw=env.AJINE_CUSTOMER_REGISTRY_KEY||'';
 if(!/^[a-f0-9]{64}$/i.test(raw)||!env.AJINE_DIRECTUS_TOKEN||
  !env.AJINE_CUSTOMER_CLERK_ISSUER)throw Error('CUSTOMER_EMAIL_VAULT_CONFIG_MISSING');
 const root=Buffer.from(raw,'hex'),salt=Buffer.from('AJINE-CUSTOMER-v1');
 return {
  enc:Buffer.from(hkdfSync('sha256',root,salt,Buffer.from('aes256gcm'),32)),
  lookup:Buffer.from(hkdfSync('sha256',root,salt,Buffer.from('hmacsha256'),32)),
  emailLookup:Buffer.from(hkdfSync('sha256',root,salt,Buffer.from('email-lookup-v1'),32))
 };
}
const mac=(value,key)=>createHmac('sha256',key).update(value,'utf8').digest('hex');
const aad=(id,lookup)=>Buffer.from('AJINE-CUSTOMER-v1\0'+id+'\0'+lookup,'utf8');
function decipher(envelope,id,lookup,key){
 if(envelope?.version!==1||envelope?.alg!=='AES-256-GCM')throw Error('CUSTOMER_EMAIL_VAULT_ENVELOPE_INVALID');
 const iv=Buffer.from(envelope.iv||'','base64');
 const tag=Buffer.from(envelope.tag||'','base64');
 const ciphertext=Buffer.from(envelope.ciphertext||'','base64');
 if(iv.length!==12||tag.length!==16||!ciphertext.length||ciphertext.length>4096)
  throw Error('CUSTOMER_EMAIL_VAULT_ENVELOPE_INVALID');
 const d=createDecipheriv('aes-256-gcm',key,iv);
 d.setAAD(aad(id,lookup));d.setAuthTag(tag);
 return JSON.parse(Buffer.concat([d.update(ciphertext),d.final()]).toString('utf8'));
}
function encipher(record,id,lookup,key){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);
 c.setAAD(aad(id,lookup));
 const ciphertext=Buffer.concat([c.update(JSON.stringify(record),'utf8'),c.final()]);
 return {version:1,alg:'AES-256-GCM',iv:iv.toString('base64'),
  tag:c.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')};
}
export async function attachSignedVerifiedEmailFile(file,{env=process.env,request=fetch}={}){
 const valid=verifyCustomerEmailFile(file,{env});
 const k=keys(env);
 if(valid.clerkIssuer!==env.AJINE_CUSTOMER_CLERK_ISSUER||
  !MAIL.test(valid.email))throw Error('CUSTOMER_EMAIL_IDENTITY_MISMATCH');
 const lookup='c1_'+mac(valid.clerkIssuer+'\0'+valid.clerkUserId,k.lookup);
 const emailLookup='e1_'+mac(valid.email,k.emailLookup);
 const headers={Authorization:'Bearer '+env.AJINE_DIRECTUS_TOKEN,'Content-Type':'application/json'};
 const filter=new URLSearchParams({'filter[customer_identity_lookup][_eq]':lookup,
  fields:'id,ajine_customer_id,customer_identity_lookup,customer_encrypted_payload,customer_email_lookup',limit:'2'});
 async function get(){
  const r=await request(BASE+'?'+filter,{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('CUSTOMER_EMAIL_READ_UNAVAILABLE');
  const rows=(await r.json()).data;
  if(!Array.isArray(rows)||rows.length!==1)throw Error('CUSTOMER_EMAIL_ACCOUNT_NOT_FOUND');
  const row=rows[0];
  if(!ID.test(row.ajine_customer_id||'')||row.customer_identity_lookup!==lookup)
   throw Error('CUSTOMER_EMAIL_IDENTITY_MISMATCH');
  const identity=decipher(row.customer_encrypted_payload,row.ajine_customer_id,lookup,k.enc);
  if(identity.clerk_user_id!==valid.clerkUserId||
   identity.clerk_issuer!==valid.clerkIssuer||!identity.first_seen_at)
    throw Error('CUSTOMER_EMAIL_IDENTITY_MISMATCH');
  return {row,identity};
 }
 const {row,identity}=await get();
 if(identity.verified_email){
  if(identity.verified_email!==valid.email||row.customer_email_lookup!==emailLookup)
   throw Error('CUSTOMER_EMAIL_CONFLICT');
  return {stored:true,outcome:'existing'};
 }
 if(row.customer_email_lookup)throw Error('CUSTOMER_EMAIL_CONFLICT');
 // Never publish email in a plain Directus field. Only a keyed opaque lookup
 // and a newly encrypted payload are sent to the NFT vault.
 const updated=encipher({...identity,verified_email:valid.email,
  email_verified_at:valid.verifiedAt,email_provenance:'signed_customer_file_v1'},
  row.ajine_customer_id,lookup,k.enc);
 const patch=await request(BASE+'/'+encodeURIComponent(row.id),{
  method:'PATCH',headers,redirect:'error',
  body:JSON.stringify({customer_encrypted_payload:updated,customer_email_lookup:emailLookup}),
  signal:AbortSignal.timeout(10000)
 });
 if(!patch.ok)throw Error('CUSTOMER_EMAIL_VAULT_WRITE_FAILED');
 const confirmed=await get();
 if(confirmed.identity.verified_email!==valid.email||
  confirmed.row.customer_email_lookup!==emailLookup||
  confirmed.identity.email_provenance!=='signed_customer_file_v1')
  throw Error('CUSTOMER_EMAIL_READBACK_NOT_CONFIRMED');
 return {stored:true,outcome:'encrypted_email_attached'};
}
