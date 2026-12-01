// NFT-only marketplace session boundary. Third Party is never called.
// An NFT-side verifier must have matched a protected inbound customer JSON
// record and independently verified control of the enrolled contact address.
// This module is a guarded adapter, not an HTTP endpoint or OTP implementation.
import {submitAuthenticatedMarketplaceBid} from './marketplaceAuthenticatedBid.mjs';
const NFTID=/^AJINE-CUSTOMER-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function nftVerifiedMarketplaceIdentity(nftSession){
 if(!nftSession||nftSession.issuer!=='ajine_nft'||
  nftSession.verifiedByNftServer!==true||nftSession.protectedCustomerRecordMatched!==true||
  nftSession.emailChallengeVerified!==true||
  !NFTID.test(nftSession.ajineCustomerId||'')||
  nftSession.revoked===true||
  !Number.isFinite(nftSession.expiresAt)||nftSession.expiresAt<=Date.now())
  throw Error('NFT_CUSTOMER_EMAIL_SESSION_REQUIRED');
 return Object.freeze({authenticated:true,emailVerified:true,
  accountId:nftSession.ajineCustomerId,source:'nft_protected_customer_email_verified'});
}
// Only the trusted NFT-side verifier may call this with a server-owned nftSession.
// Never deserialize nftSession from a POST body or browser localStorage.
export async function submitNftMarketplaceBid({nftSession,body,database}){
 const identity=nftVerifiedMarketplaceIdentity(nftSession);
 return submitAuthenticatedMarketplaceBid({identity,body,...(database?{database}:{})});
}
