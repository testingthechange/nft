import {randomUUID} from 'node:crypto';
import {withMarketplaceDatabase} from './marketplacePersistence.mjs';
import {sendMarketplaceEmail} from './marketplaceResend.mjs';
import {resolveLabRecipient} from './encryptedCustomerRegistration.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function cents(v){if(typeof v!=='string'||!/^\d{1,6}(\.\d{1,2})?$/.test(v)||Number(v)<=0)throw Error('INVALID_AMOUNT');return Math.round(Number(v)*100);}
export async function skinMarket(accountId,body){
 if(!body||typeof body!=='object')throw Error('INVALID_INPUT');
 const result=await withMarketplaceDatabase(async db=>{
  if(body.action==='read'){
   const listings=(await db.query('SELECT id,title,ask_cents,created_at,seller_id=$1 AS mine FROM ajine_private.skin_lab_listings WHERE withdrawn_at IS NULL ORDER BY created_at DESC LIMIT 100',[accountId])).rows;
   const offers=(await db.query(`SELECT b.id,b.bid_cents,b.status,l.title,l.seller_id=$1 AS incoming FROM ajine_private.skin_lab_bids b JOIN ajine_private.skin_lab_listings l ON l.id=b.listing_id WHERE l.seller_id=$1 OR b.buyer_id=$1 ORDER BY b.created_at DESC LIMIT 100`,[accountId])).rows;
   const postings=(await db.query(`SELECT l.id,l.title,l.ask_cents,l.created_at,CASE WHEN l.withdrawn_at IS NOT NULL THEN 'removed' WHEN EXISTS(SELECT 1 FROM ajine_private.skin_lab_bids b WHERE b.listing_id=l.id AND b.status='accepted') THEN 'reserved' ELSE 'active' END AS status,(SELECT count(*)::int FROM ajine_private.skin_lab_bids b WHERE b.listing_id=l.id AND b.status='pending') AS pending_offers FROM ajine_private.skin_lab_listings l WHERE l.seller_id=$1 ORDER BY l.created_at DESC`,[accountId])).rows;
   return {listings,offers,postings};
  }
  await db.query('BEGIN');
  try{
   let notice=null;
   if(body.action==='list'){
    await db.query('INSERT INTO ajine_private.skin_lab_listings(id,seller_id,title,ask_cents) VALUES($1,$2,$3,$4)',[randomUUID(),accountId,(typeof body.title==='string'&&/^(Beta Max — Demo Album [1-3]|Demo Jingle [1-5])$/.test(body.title)?body.title:'Beta Max — Test Slab'),cents(body.amount)]);
   }else if(['edit','remove'].includes(body.action)&&uuid.test(body.id||'')){
    const l=(await db.query('SELECT * FROM ajine_private.skin_lab_listings WHERE id=$1 AND seller_id=$2 FOR UPDATE',[body.id,accountId])).rows[0];
    if(!l||l.withdrawn_at)throw Error('INVALID_LISTING');
    const blocked=(await db.query("SELECT 1 FROM ajine_private.skin_lab_bids WHERE listing_id=$1 AND status IN ('pending','accepted') LIMIT 1",[l.id])).rows.length;
    if(blocked)throw Error('RESOLVE_OFFERS_FIRST');
    if(body.action==='edit')await db.query('UPDATE ajine_private.skin_lab_listings SET ask_cents=$2 WHERE id=$1',[l.id,cents(body.amount)]);
    else await db.query('UPDATE ajine_private.skin_lab_listings SET withdrawn_at=now() WHERE id=$1',[l.id]);
   }else if(body.action==='bid'&&uuid.test(body.id||'')){
    const l=(await db.query('SELECT * FROM ajine_private.skin_lab_listings WHERE id=$1 FOR UPDATE',[body.id])).rows[0];
    if(!l||l.withdrawn_at||l.seller_id===accountId)throw Error('INVALID_LISTING');
    const id=randomUUID();
    await db.query('INSERT INTO ajine_private.skin_lab_bids(id,listing_id,buyer_id,bid_cents) VALUES($1,$2,$3,$4)',[id,l.id,accountId,cents(body.amount)]);
    notice={id:'skin-lab-offer-'+id,bid:id,recipient:l.seller_id,kind:'offer'};
   }else if(body.action==='respond'&&uuid.test(body.id||'')&&['accepted','declined'].includes(body.decision)){
    const b=(await db.query(`UPDATE ajine_private.skin_lab_bids b SET status=$3 FROM ajine_private.skin_lab_listings l WHERE b.id=$1 AND b.listing_id=l.id AND l.seller_id=$2 AND b.status='pending' RETURNING b.*`,[body.id,accountId,body.decision])).rows[0];
    if(!b)throw Error('INVALID_OFFER');
    notice={id:'skin-lab-response-'+b.id,bid:b.id,recipient:b.buyer_id,kind:'response'};
   }else throw Error('INVALID_ACTION');
   if(notice)await db.query('INSERT INTO ajine_private.skin_lab_mail(id,bid_id,recipient_id,kind) VALUES($1,$2,$3,$4)',[notice.id,notice.bid,notice.recipient,notice.kind]);
   await db.query('COMMIT');return {notice};
  }catch(e){await db.query('ROLLBACK');throw e;}
 });
 if(!result.notice)return {...result,ok:true};
 const n=result.notice;
 try{
  const customer=await resolveLabRecipient(n.recipient);
  const sent=await sendMarketplaceEmail({recipient:customer.email,subject:n.kind==='offer'?'AJINE TEST: New buyer offer':'AJINE TEST: Seller response',body:n.kind==='offer'?'A buyer submitted a test bid. Open your Skin marketplace Seller Inbox to review. No payment or transfer occurred.':'The seller responded to your test bid. Open your Skin marketplace to review. No payment or transfer occurred.',noticeId:n.id});
  if(!sent.accepted)throw Error('MAIL_FAILED');
  await withMarketplaceDatabase(db=>db.query('UPDATE ajine_private.skin_lab_mail SET accepted_at=now() WHERE id=$1',[n.id]));
  return {ok:true,email:'provider_accepted'};
 }catch{return {ok:true,email:'pending'};}
}
