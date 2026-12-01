// NFT-only protected customer email file contract.
// Not a public API endpoint. Signed by trusted purchase backend after verified
// account email evidence; never constructed from an unverified browser form.
import {createHmac,timingSafeEqual} from 'node:crypto';
const EMAIL=/^[^\s@<>]{1,64}@[^\s@<>]{1,189}\.[^\s@<>]{2,}$/;
const USER=/^user_[A-Za-z0-9]+$/;
const ISSUER=/^https:\/\/[A-Za-z0-9.-]+\/?$/;
const REG=/^[1-9][0-9]{0,17}$/;
const FIELDS=['schema_version','event_type','registration_id','clerk_user_id',
 'clerk_issuer','verified_email','verified_at','verification_source'];
function key(env){
 const k=env.AJINE_CUSTOMER_EMAIL_HANDOFF_KEY||'';
 if(!/^[a-f0-9]{64}$/i.test(k))throw Error('CUSTOMER_EMAIL_FILE_KEY_MISSING');
 return Buffer.from(k,'hex');
}
function canonical(file){return JSON.stringify(FIELDS.map(f=>file[f]));}
function validate(file){
 if(!file||typeof file!=='object'||Array.isArray(file)||
  Object.keys(file).some(k=>![...FIELDS,'signature'].includes(k))||
  FIELDS.some(k=>file[k]===undefined))throw Error('CUSTOMER_EMAIL_FILE_INVALID');
 if(file.schema_version!==1||file.event_type!=='customer.email.verified'||
  file.verification_source!=='thirdparty_server_verified_email'||
  !REG.test(file.registration_id)||!USER.test(file.clerk_user_id)||
  !ISSUER.test(file.clerk_issuer)||typeof file.verified_email!=='string'||
  !EMAIL.test(file.verified_email)||file.verified_email!==file.verified_email.trim().toLowerCase()||
  file.verified_email.length>254||
  typeof file.verified_at!=='string'||!Number.isFinite(Date.parse(file.verified_at))||
  !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(file.verified_at))
   throw Error('CUSTOMER_EMAIL_FILE_INVALID');
 const verifiedAt=Date.parse(file.verified_at);
 if(verifiedAt>Date.now()+60000 || verifiedAt<Date.now()-24*60*60*1000)
  throw Error('CUSTOMER_EMAIL_FILE_EXPIRED');
 return true;
}
export function signVerifiedCustomerEmailFile(fields,{env=process.env}={}){
 // Only trusted verified-email sender may call. This function does NOT verify
 // customer email itself: the caller must do so before attesting.
 const data={...fields};
 validate(data);
 return Object.freeze({...data,signature:createHmac('sha256',key(env)).update(canonical(data)).digest('hex')});
}
export function verifyCustomerEmailFile(file,{env=process.env}={}){
 validate(file);
 const signature=file.signature;
 if(typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature))
  throw Error('CUSTOMER_EMAIL_FILE_SIGNATURE_INVALID');
 const expected=createHmac('sha256',key(env)).update(canonical(file)).digest();
 const provided=Buffer.from(signature,'hex');
 if(provided.length!==expected.length||!timingSafeEqual(provided,expected))
  throw Error('CUSTOMER_EMAIL_FILE_SIGNATURE_INVALID');
 return Object.freeze({
  registrationId:file.registration_id,
  clerkUserId:file.clerk_user_id,clerkIssuer:file.clerk_issuer,
  email:file.verified_email,verifiedAt:file.verified_at
 });
}
