// Private seller-offer email dispatch. Not a public route.
// Run from a trusted backend worker after verified buyer bid persistence.
// Recipient resolution MUST come from an authenticated account registry, never client input.
import {sendMarketplaceEmail} from './marketplaceResend.mjs';
const TYPES=new Set(['seller_listing_confirmation','seller_new_offer','buyer_offer_response']);
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
function money(cents){return '$'+(Number(cents)/100).toFixed(2);}
export function marketplaceNoticeContent({eventType,slabReference,bidCents,listingId}){
 if(typeof slabReference!=='string'||slabReference.length<1||slabReference.length>256||
 !/^[0-9a-f-]{36}$/i.test(listingId||''))throw Error('NOTICE_INVALID');
 if(eventType==='seller_new_offer'){
  if(!Number.isSafeInteger(bidCents)||bidCents<=0)throw Error('NOTICE_INVALID_PRICE');
  return {
   subject:'SELLER: New buyer offer — Block Radius',
   body:`SELLER NOTIFICATION\n\nA buyer has submitted an offer of ${money(bidCents)} for your NFT slab.\nCard: ${slabReference}\nListing: ${listingId}\n\nOpen your Block Radius Seller Inbox to review the offer.\nNo payment or NFT ownership transfer has occurred.`
  };
 }
 if(eventType==='seller_listing_confirmation')
  return {subject:'SELLER: Confirm your Block Radius listing',body:`SELLER NOTIFICATION\n\nA listing confirmation is pending for ${slabReference}.\nListing: ${listingId}\n\nConfirm through your authenticated account. This email contains no action link and does not publish your listing.`};
 if(eventType==='buyer_offer_response')
  return {subject:'BUYER: Seller responded — Block Radius',body:`BUYER NOTIFICATION\n\nThe seller responded to your offer for ${slabReference}.\nListing: ${listingId}\n\nOpen your authenticated Buyer Inbox to see the decision. No payment or ownership transfer occurred.`};
 throw Error('NOTICE_TYPE_INVALID');
}
// Claim one event and perform provider send while holding a bounded single row lock;
// COMMIT status only after provider acceptance. Retrying uses stable outbox event_key
// as the Resend idempotency key. Requires a separate backend scheduler/trigger.
export async function deliverNextMarketplaceNotice(db,{resolveVerifiedRecipient,send=sendMarketplaceEmail}={}){
 if(typeof resolveVerifiedRecipient!=='function')throw Error('VERIFIED_EMAIL_RESOLVER_REQUIRED');
 await db.query('BEGIN');
 try{
  const result=await db.query(`SELECT q.id,q.event_key,q.event_type,q.recipient_account_id,q.offer_id,
      l.id AS listing_id,l.slab_reference,o.bid_cents
    FROM ajine_private.marketplace_email_outbox q
    JOIN ajine_private.marketplace_listings l ON l.id=q.listing_id
    LEFT JOIN ajine_private.marketplace_offers o ON o.id=q.offer_id AND o.listing_id=q.listing_id
    WHERE q.status IN ('pending','failed')
    ORDER BY q.created_at,q.id FOR UPDATE OF q SKIP LOCKED LIMIT 1`);
  const row=result.rows[0];
  if(!row){await db.query('COMMIT');return {status:'empty'};}
  if(!TYPES.has(row.event_type))throw Error('INVALID_OUTBOX_TYPE');
  // A seller listing confirmation email must not be misrepresented as a clickable confirmation.
  const verified=await resolveVerifiedRecipient(row.recipient_account_id);
  if(!verified||verified.accountId!==row.recipient_account_id||
   verified.emailVerified!==true||!EMAIL.test(verified.email||''))
   throw Error('VERIFIED_RECIPIENT_REQUIRED');
  const {subject,body}=marketplaceNoticeContent({
   eventType:row.event_type,slabReference:row.slab_reference,
   bidCents:row.bid_cents===null?null:Number(row.bid_cents),listingId:row.listing_id
  });
  const sent=await send({recipient:verified.email,subject,body,noticeId:row.event_key});
  if(sent?.accepted!==true||typeof sent.providerId!=='string')throw Error('PROVIDER_NOT_ACCEPTED');
  await db.query(`UPDATE ajine_private.marketplace_email_outbox
    SET status='provider_accepted',attempts=attempts+1,provider_id=$2,delivered_to_provider_at=now(),last_error_code=NULL
    WHERE id=$1`,[row.id,sent.providerId]);
  await db.query('COMMIT');
  return {status:'provider_accepted',eventType:row.event_type,noticeId:row.id};
 }catch(error){
  await db.query('ROLLBACK').catch(()=>{});
  // Leave pending records untouched for deliberate retry (stable idempotency key).
  throw error;
 }
}
