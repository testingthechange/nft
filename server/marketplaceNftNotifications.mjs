// NFT-only marketplace mail dispatch, using the email enrolled at Skin App
// setup AFTER successful NFT PIN verification. No Third Party runtime calls.
import {withMarketplaceDatabase} from './marketplacePersistence.mjs';
import {deliverNextMarketplaceNotice} from './marketplaceBidEmailWorker.mjs';
import {resolveNftMarketplaceRecipient} from './skinAppVerifiedContact.mjs';
export async function deliverNextNftMarketplaceEmail({
 database=withMarketplaceDatabase,resolveVerifiedRecipient=resolveNftMarketplaceRecipient,
 send
}={}){
 return database(db=>deliverNextMarketplaceNotice(db,{
  resolveVerifiedRecipient,...(send?{send}:{})
 }));
}
// Invoked only by a trusted NFT worker. No automatic polling, browser route,
// or public mail trigger. A production worker needs separate admission controls.
