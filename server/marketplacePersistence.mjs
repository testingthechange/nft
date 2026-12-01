// Marketplace private persistence primitives. NOT wired to synthetic UI or public routes.
// Callers must complete session authentication, seller-chain ownership verification,
// seller email confirmation and notification recipient resolution BEFORE these writes.
import pg from 'pg';
const CONTRACT=/^0x[0-9a-fA-F]{40}$/;
function requiredId(value){return typeof value==='string'&&value.length>=4&&value.length<=256&& !value.startsWith('SYNTHETIC_') && !value.includes('DEMO');}
function cents(value){return Number.isSafeInteger(value)&&value>0;}
export function marketplacePricing(askCents){
 if(!cents(askCents))throw Error('INVALID_PRICE');
 if(askCents<30000)return {tier:'seller_direct',feeCents:0,buyerTotalCents:askCents,rule:'marketplace-v1'};
 if(askCents<70000)return {tier:'buyer_service_fee',feeCents:2500,buyerTotalCents:askCents+2500,rule:'marketplace-v1'};
 const feeCents=Math.round(askCents*.22);
 return {tier:'sales_team_review',feeCents,buyerTotalCents:askCents+feeCents,rule:'marketplace-v1'};
}
export async function withMarketplaceDatabase(callback){
 const url=process.env.AJINE_CAMPAIGN_DATABASE_URL;
 if(!url)throw Error('MARKETPLACE_DATABASE_NOT_CONFIGURED');
 const client=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:8000});
 await client.connect();
 try{
  const {rows}=await client.query('SELECT current_database() AS name');
  if(rows[0]?.name!=='ajine_nft_postgres')throw Error('MARKETPLACE_WRONG_DATABASE');
  return await callback(client);
 }finally{await client.end();}
}
async function transaction(db,callback){
 await db.query('BEGIN');
 try{const result=await callback();await db.query('COMMIT');return result;}
 catch(e){await db.query('ROLLBACK');throw e;}
}
// 'verified' is a server-issued immutable record, never a client boolean.
export async function persistVerifiedListing(db,{sellerAccountId,chainId,contractAddress,tokenId,slabReference,askedDate,askCents,verified}){
 if(!requiredId(sellerAccountId)||!Number.isSafeInteger(chainId)||chainId<=0||!CONTRACT.test(contractAddress||'')||
 !/^\d{1,78}$/.test(String(tokenId))||typeof slabReference!=='string'||slabReference.length<1||slabReference.length>256||
 !/^\d{4}-\d{2}-\d{2}$/.test(askedDate||'')||!cents(askCents)||
 !verified||verified.sellerAccountId!==sellerAccountId||verified.chainId!==chainId||
 verified.contractAddress?.toLowerCase()!==contractAddress.toLowerCase()||
 String(verified.tokenId)!==String(tokenId)||!CONTRACT.test(verified.ownerWallet||'')||
 !Number.isFinite(Date.parse(verified.checkedAt))||Date.now()-Date.parse(verified.checkedAt)>120000||
 Date.parse(verified.checkedAt)>Date.now()+5000)throw Error('LISTING_VERIFICATION_REQUIRED');
 const price=marketplacePricing(askCents);
 return transaction(db,async()=>{
  const {rows}=await db.query(`INSERT INTO ajine_private.marketplace_listings
  (seller_account_id,chain_id,contract_address,token_id,slab_reference,asked_date,ask_cents,fee_cents,buyer_total_cents,fee_rule_version,owner_wallet,ownership_checked_at)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id,status`,
  [sellerAccountId,chainId,contractAddress.toLowerCase(),String(tokenId),slabReference,askedDate,askCents,price.feeCents,price.buyerTotalCents,price.rule,verified.ownerWallet.toLowerCase(),verified.checkedAt]);
  const listing=rows[0];
  // Seller confirmation delivery is queued, not sent inside the transaction.
  await db.query(`INSERT INTO ajine_private.marketplace_email_outbox
   (event_key,event_type,listing_id,recipient_account_id)
   VALUES($1,'seller_listing_confirmation',$2,$3)`,
   ['sellerlisting_'+listing.id.replaceAll('-',''),listing.id,sellerAccountId]);
  return {id:listing.id,status:listing.status,...price};
 });
}
export async function persistVerifiedOffer(db,{listingId,buyerAccountId,bidCents}){
 if(!/^[0-9a-fA-F-]{36}$/.test(listingId||'')||!requiredId(buyerAccountId)||!cents(bidCents))
  throw Error('OFFER_INVALID');
 return transaction(db,async()=>{
  // Row lock coordinates with seller withdraw/accept paths.
  const {rows}=await db.query(`SELECT id,seller_account_id,status FROM ajine_private.marketplace_listings WHERE id=$1 FOR UPDATE`,[listingId]);
  const listing=rows[0];
  if(!listing||listing.status!=='active'||listing.seller_account_id===buyerAccountId)throw Error('LISTING_NOT_AVAILABLE');
  const offers=await db.query(`INSERT INTO ajine_private.marketplace_offers(listing_id,buyer_account_id,bid_cents)
   VALUES($1,$2,$3) RETURNING id,status`,[listingId,buyerAccountId,bidCents]);
  const offer=offers.rows[0];
  await db.query(`INSERT INTO ajine_private.marketplace_email_outbox
   (event_key,event_type,listing_id,offer_id,recipient_account_id)
   VALUES($1,'seller_new_offer',$2,$3,$4)`,
   ['selleroffer_'+offer.id.replaceAll('-',''),listingId,offer.id,listing.seller_account_id]);
  return {id:offer.id,status:offer.status,listingId};
 });
}
