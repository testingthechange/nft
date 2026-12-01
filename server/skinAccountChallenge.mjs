import {randomInt,randomBytes,createHmac,timingSafeEqual} from 'node:crypto';
import {resolveRegisteredSkinCustomer} from './encryptedCustomerRegistration.mjs';
import {sendMarketplaceEmail} from './marketplaceResend.mjs';

// Private foundation only. A public caller must enforce durable rate limits,
// atomic challenge consumption and session binding before using this module.
function digest(id,code,key){return createHmac('sha256',key).update('skin-email-v1\0'+id+'\0'+code).digest('hex');}
function keyFor(env){const key=env.AJINE_CUSTOMER_REGISTRY_KEY;if(!/^[a-f0-9]{64}$/i.test(key||''))throw Error('SKIN_KEY_MISSING');return Buffer.from(key,'hex');}
export async function prepareSkinEmailChallenge(email,{env=process.env,resolve=resolveRegisteredSkinCustomer,send=sendMarketplaceEmail}={}){
 const key=keyFor(env);
 const customer=await resolve(email,{env});
 if(!customer)return null;
 const id=randomBytes(32).toString('hex'),code=String(randomInt(0,1000000)).padStart(6,'0');
 const challenge={id,accountId:customer.accountId,email:customer.email,digest:digest(id,code,key),expiresAt:Date.now()+300000,attempts:0};
 await send({recipient:customer.email,subject:'AJINE Skin App verification',body:'Your AJINE verification code is '+code+'. It expires in 5 minutes. If you did not request this code, ignore this email.',noticeId:'skin-'+id,env});
 return challenge;
}
// Caller must persist and atomically consume the challenge, including failed
// attempts, before returning any identity or issuing a session.
export function checkSkinEmailChallenge(challenge,code,{env=process.env,now=Date.now()}={}){
 if(!challenge||!Number.isSafeInteger(challenge.attempts)||challenge.attempts<0||challenge.attempts>=5||!Number.isFinite(challenge.expiresAt)||now>=challenge.expiresAt||!/^\d{6}$/.test(code||'')||! /^[a-f0-9]{64}$/.test(challenge.digest||''))return false;
 return timingSafeEqual(Buffer.from(challenge.digest,'hex'),Buffer.from(digest(challenge.id,code,keyFor(env)),'hex'));
}
