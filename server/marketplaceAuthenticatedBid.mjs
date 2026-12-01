// Secure marketplace bid admission boundary.
// It is NOT a public endpoint: the calling server must resolve the identity from a
// verified account session, never from a browser-supplied account ID or demo PIN.
// No payment, transfer, or automatic email is triggered here.
import {persistVerifiedOffer,withMarketplaceDatabase,marketplacePricing} from './marketplacePersistence.mjs';

const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function verifiedAccount(identity){
 if(!identity||identity.authenticated!==true||identity.emailVerified!==true||
 typeof identity.accountId!=='string'||identity.accountId.length<4||
 identity.accountId.length>256||identity.accountId.includes('DEMO')||
 identity.accountId.startsWith('SYNTHETIC_')||identity.source==='skin_app_mock')
  throw Error('VERIFIED_BUYER_SESSION_REQUIRED');
 return identity.accountId;
}
export function validateMarketplaceBidInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||!ID.test(body.listingId||'')||
 typeof body.amount!=='string'||!/^\d{1,9}(?:\.\d{1,2})?$/.test(body.amount))
  throw Error('INVALID_BID_INPUT');
 const bidCents=Math.round(Number(body.amount)*100);
 // Price computations occur only on server.
 marketplacePricing(bidCents);
 return {listingId:body.listingId,bidCents};
}
export async function submitAuthenticatedMarketplaceBid({identity,body,database=withMarketplaceDatabase}){
 const buyerAccountId=verifiedAccount(identity);
 const {listingId,bidCents}=validateMarketplaceBidInput(body);
 const offer=await database(db=>persistVerifiedOffer(db,{listingId,buyerAccountId,bidCents}));
 // The transactional persistence function creates an outbox notification.
 // A separate verified-recipient worker processes it; no inline send here.
 return {ok:true,offerId:offer.id,status:offer.status,listingId:offer.listingId,
  notification:'queued',payment:'none',transfer:'none'};
}
