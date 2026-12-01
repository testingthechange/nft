// Shared Third Party Clerk account adapter for NFT marketplace.
// JWT must be independently verified; no browser-supplied account IDs or claims.
import {verifyMarketplaceClerkIdentity} from './marketplaceClerkIdentity.mjs';
export async function authenticatedMarketplaceCustomer(authorization,options={}){
 const verified=await verifyMarketplaceClerkIdentity({authorization,...options});
 if(verified.verified!==true||!/^user_[A-Za-z0-9]+$/.test(verified.userId||''))
  throw Error('MARKETPLACE_ACCOUNT_VERIFICATION_FAILED');
 // The session proves Clerk identity only. Email verification and NFT ownership
 // are separate checks; do not set emailVerified=true without a trusted lookup.
 return Object.freeze({authenticated:true,accountId:verified.userId,
  source:'third_party_clerk_verified',emailVerified:false,
  emailVerificationPending:true});
}
