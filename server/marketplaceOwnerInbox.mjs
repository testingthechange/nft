// Private marketplace owner-scoped reads and seller decisions.
// No public routes. A trusted, authenticated session must supply accountId.
function accountId(value){
 if(typeof value!=='string'||value.length<4||value.length>256||
  value.startsWith('SYNTHETIC_')||value.includes('DEMO'))throw Error('AUTHENTICATED_ACCOUNT_REQUIRED');
 return value;
}
function uuid(value){
 if(typeof value!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))
  throw Error('INVALID_RECORD_ID');
 return value;
}
async function inTransaction(db,fn){
 await db.query('BEGIN');
 try{const result=await fn();await db.query('COMMIT');return result;}
 catch(e){await db.query('ROLLBACK');throw e;}
}
// These queries do not return any email addresses, wallets or private seller contact details.
export async function readSellerMarketplaceInbox(db,authenticatedSellerId){
 const seller=accountId(authenticatedSellerId);
 const {rows}=await db.query(`
 SELECT o.id,o.listing_id,o.bid_cents,o.status,o.created_at,o.responded_at,
        l.slab_reference,l.ask_cents
 FROM ajine_private.marketplace_offers o
 JOIN ajine_private.marketplace_listings l ON l.id=o.listing_id
 WHERE l.seller_account_id=$1
 ORDER BY o.created_at DESC,o.id DESC LIMIT 100`,[seller]);
 return rows;
}
export async function readBuyerMarketplaceOffers(db,authenticatedBuyerId){
 const buyer=accountId(authenticatedBuyerId);
 const {rows}=await db.query(`
 SELECT o.id,o.listing_id,o.bid_cents,o.status,o.created_at,o.responded_at,
        l.slab_reference,l.status AS listing_status
 FROM ajine_private.marketplace_offers o
 JOIN ajine_private.marketplace_listings l ON l.id=o.listing_id
 WHERE o.buyer_account_id=$1
 ORDER BY o.created_at DESC,o.id DESC LIMIT 100`,[buyer]);
 return rows;
}
export async function respondToMarketplaceOffer(db,{authenticatedSellerId,offerId,decision}){
 const seller=accountId(authenticatedSellerId),id=uuid(offerId);
 if(!['accepted','declined'].includes(decision))throw Error('INVALID_OFFER_DECISION');
 return inTransaction(db,async()=>{
  // Lock listing before offer, same lock order as incoming offers.
  const found=await db.query(`SELECT l.id,l.status,l.seller_account_id
    FROM ajine_private.marketplace_listings l
    JOIN ajine_private.marketplace_offers o ON o.listing_id=l.id
    WHERE o.id=$1 FOR UPDATE OF l`,[id]);
  const listing=found.rows[0];
  if(!listing||listing.seller_account_id!==seller||listing.status!=='active')
   throw Error('OFFER_NOT_AVAILABLE');
  const offer=await db.query(`SELECT id,buyer_account_id,status FROM ajine_private.marketplace_offers
   WHERE id=$1 AND listing_id=$2 FOR UPDATE`,[id,listing.id]);
  const row=offer.rows[0];
  if(!row||row.status!=='pending_seller_response')throw Error('OFFER_ALREADY_DECIDED');
  await db.query(`UPDATE ajine_private.marketplace_offers SET status=$1,responded_at=now() WHERE id=$2`,[decision,id]);
  // Offer acceptance is NOT sale completion. No payment, ownership or listing sold status change.
  await db.query(`INSERT INTO ajine_private.marketplace_email_outbox
   (event_key,event_type,listing_id,offer_id,recipient_account_id)
   VALUES($1,'buyer_offer_response',$2,$3,$4)`,
   ['buyerresponse_'+id.replaceAll('-',''),listing.id,id,row.buyer_account_id]);
  return {offerId:id,status:decision,listingId:listing.id,transaction:'none',transfer:'none'};
 });
}
export async function readPublishedMarketplaceListings(db,{limit=50}={}){
 if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('INVALID_LIMIT');
 const {rows}=await db.query(`SELECT id,slab_reference,ask_cents,fee_cents,buyer_total_cents,
  chain_id,contract_address,token_id
  FROM ajine_private.marketplace_listings
  WHERE status='active' ORDER BY created_at DESC,id DESC LIMIT $1`,[limit]);
 // Public-facing caller must separately confirm fresh owner state and listing eligibility.
 return rows;
}
