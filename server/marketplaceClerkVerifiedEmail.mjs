// Read-only verified customer-email lookup from the EXISTING Third Party Clerk instance.
// Server-only. Never use a browser-provided email address as a marketplace recipient.
import {authenticatedMarketplaceCustomer} from './marketplaceThirdPartyAccount.mjs';
const USER=/^user_[A-Za-z0-9]+$/;
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export async function resolveVerifiedClerkEmail(accountId,{secretKey=process.env.CLERK_SECRET_KEY,fetchImpl=fetch}={}){
 if(typeof accountId!=='string'||!USER.test(accountId))throw Error('CLERK_ACCOUNT_ID_REQUIRED');
 if(typeof secretKey!=='string'||!/^sk_(test|live)_/.test(secretKey)||secretKey.length<20)
  throw Error('CLERK_BACKEND_KEY_NOT_CONFIGURED');
 let response;
 try{
  response=await fetchImpl('https://api.clerk.com/v1/users/'+encodeURIComponent(accountId),{
   method:'GET',redirect:'error',
   headers:{Authorization:'Bearer '+secretKey,Accept:'application/json'},
   signal:AbortSignal.timeout(7000)
  });
 }catch{throw Error('CLERK_ACCOUNT_LOOKUP_UNAVAILABLE');}
 if(!response.ok)throw Error('CLERK_ACCOUNT_LOOKUP_FAILED');
 const user=await response.json();
 if(user?.id!==accountId||user?.banned===true||user?.locked===true)
  throw Error('CLERK_ACCOUNT_NOT_ELIGIBLE');
 const addresses=Array.isArray(user.email_addresses)?user.email_addresses:[];
 const primary=addresses.find(a=>a?.id===user.primary_email_address_id);
 if(!primary||!EMAIL.test(primary.email_address||'')||primary.verification?.status!=='verified')
  throw Error('CLERK_PRIMARY_EMAIL_NOT_VERIFIED');
 return Object.freeze({accountId,email:primary.email_address,emailVerified:true});
}

// Sign-in identity comes solely from a Clerk verified signed session, not form input.
export async function authenticateMarketplaceBuyer(authorization,{verifyOptions,emailOptions}={}){
 const account=await authenticatedMarketplaceCustomer(authorization,verifyOptions);
 const email=await resolveVerifiedClerkEmail(account.accountId,emailOptions);
 return Object.freeze({...account,emailVerified:true,emailVerificationPending:false,
  // The email is NOT accepted from the buyer request and need not be returned by the API.
  verifiedEmailPresent:true,verifiedAt:new Date().toISOString(),verifiedAccountEmail:email.email});
}
// Outbox worker uses this private resolver, NOT the email entered in the Skin App.
export function marketplaceClerkRecipientResolver(options={}){
 return accountId=>resolveVerifiedClerkEmail(accountId,options);
}
