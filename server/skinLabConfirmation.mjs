import {resolveRegisteredSkinCustomer} from './encryptedCustomerRegistration.mjs';
import {sendMarketplaceEmail} from './marketplaceResend.mjs';
import {createHmac} from 'node:crypto';
// Delivery-only lab test. No authentication or OTP is implied.
export async function sendSkinLabConfirmation(email,{env=process.env,resolve=resolveRegisteredSkinCustomer,send=sendMarketplaceEmail,now=Date.now()}={}){
 const customer=await resolve(email,{env});
 if(!customer)return {status:404};
 // Provider idempotency prevents repeat sends within a five-minute window.
 const noticeId='skin-confirm-'+createHmac('sha256',env.AJINE_CUSTOMER_REGISTRY_KEY).update(customer.accountId+':'+Math.floor(now/300000)).digest('hex');
 const result=await send({recipient:customer.email,subject:'AJINE Skin App account confirmation test',body:'Your registered AJINE account was matched in the Skin App lab. This is a confirmation email delivery test only. No login, ownership transfer or account change has occurred.',noticeId,env});
 if(!result.accepted)throw Error('SKIN_EMAIL_NOT_ACCEPTED');
 return {status:200};
}
