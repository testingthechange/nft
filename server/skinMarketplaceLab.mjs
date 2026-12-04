import {randomUUID,randomBytes,hkdfSync,createCipheriv,createDecipheriv} from 'node:crypto';
import {withMarketplaceDatabase} from './marketplacePersistence.mjs';
import {sendMarketplaceEmail} from './marketplaceResend.mjs';
import {resolveLabRecipient} from './encryptedCustomerRegistration.mjs';
function contactKey(){
 const root=process.env.AJINE_CUSTOMER_REGISTRY_KEY||'';
 if(!/^[a-fA-F0-9]{64}$/.test(root))throw Error('CONTACT_KEY_MISSING');
 return Buffer.from(hkdfSync('sha256',Buffer.from(root,'hex'),Buffer.from('AJINE-MARKET-CONTACT-v1'),Buffer.from('aes256gcm'),32));
}
function sealContact(value,id,buyer){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',contactKey(),iv);
 c.setAAD(Buffer.from(JSON.stringify([id,buyer])));
 return [iv,c.update(value,'utf8'),c.final(),c.getAuthTag()].map(x=>x.toString('hex')).join('.');
}
function openContact(value,id,buyer){
 const [iv,data,tail,tag]=value.split('.').map(x=>Buffer.from(x,'hex'));
 const d=createDecipheriv('aes-256-gcm',contactKey(),iv);
 d.setAAD(Buffer.from(JSON.stringify([id,buyer])));d.setAuthTag(tag);
 return Buffer.concat([d.update(data),d.update(tail),d.final()]).toString('utf8');
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function cents(v){if(typeof v!=='string'||!/^\d{1,6}(\.\d{1,2})?$/.test(v)||Number(v)<=0)throw Error('INVALID_AMOUNT');return Math.round(Number(v)*100);}
// Close only a completed historical listing when its confirmed recipient is
// the account currently authorized by Directus to list this registration.
// Never retire a pending/unconfirmed transfer or a different seller's asset.
export async function retireConfirmedTransferredListing(db,registrationId,accountId){
 return db.query(`UPDATE ajine_private.skin_lab_listings l SET withdrawn_at=now()
  WHERE l.registration_id=$1 AND l.withdrawn_at IS NULL AND l.seller_id<>$2
    AND EXISTS (
      SELECT 1 FROM ajine_private.skin_lab_polygon_transfers q
      JOIN ajine_private.skin_lab_bids b ON b.id=q.bid_id
      WHERE q.listing_id=l.id AND q.buyer_id=$2
        AND q.status='confirmed' AND q.confirmed_at IS NOT NULL
        AND b.released_at IS NOT NULL
    ) RETURNING l.id`,[String(registrationId),accountId]);
}

export async function skinMarket(accountId,body,{registeredAlbum}={}){
 if(!body||typeof body!=='object')throw Error('INVALID_INPUT');
 const result=await withMarketplaceDatabase(async db=>{
  if(body.action==='messages'){
   const messages=(await db.query(`SELECT e.id,e.bid_id,b.listing_id,l.title,e.kind,e.created_at,e.read_at,e.role FROM ajine_private.skin_lab_messages e JOIN ajine_private.skin_lab_bids b ON b.id=e.bid_id JOIN ajine_private.skin_lab_listings l ON l.id=b.listing_id WHERE e.recipient_id=$1 ORDER BY e.created_at DESC NULLS LAST,e.id DESC`,[accountId])).rows;
   return {messages,unread:{seller:messages.filter(m=>m.role==='seller'&&!m.read_at).length,buyer:messages.filter(m=>m.role==='buyer'&&!m.read_at).length}};
  }
  if(body.action==='mark_read'){
   if(typeof body.id!=='string'||body.id.length>200)throw Error('INVALID_MESSAGE');
   const updated=await db.query('UPDATE ajine_private.skin_lab_messages SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND recipient_id=$2 RETURNING id,read_at',[body.id,accountId]);
   if(!updated.rowCount)throw Error('INVALID_MESSAGE');
   return {message:updated.rows[0]};
  }
  if(body.action==='read'){
   const listings=(await db.query('SELECT id,title,ask_cents,created_at,album_id,copy_number,seller_id=$1 AS mine FROM ajine_private.skin_lab_listings WHERE registration_id IS NOT NULL AND withdrawn_at IS NULL AND NOT EXISTS(SELECT 1 FROM ajine_private.skin_lab_bids b WHERE b.listing_id=skin_lab_listings.id AND b.status=\'accepted\') ORDER BY created_at DESC LIMIT 100',[accountId])).rows;
   const offers=(await db.query(`SELECT b.id,b.listing_id,b.bid_cents,b.status,b.buyer_ready_at,b.held_at,b.payment_sent_at,b.payment_not_received_at,b.released_at,(l.registration_id IS NOT NULL) AS asset_bound,l.title,l.seller_id=$1 AS incoming,CASE WHEN b.buyer_id=$1 AND b.status='accepted' THEN b.contact_envelope END AS contact_envelope FROM ajine_private.skin_lab_bids b JOIN ajine_private.skin_lab_listings l ON l.id=b.listing_id WHERE l.seller_id=$1 OR b.buyer_id=$1 ORDER BY b.created_at DESC LIMIT 100`,[accountId])).rows;
   const postings=(await db.query(`SELECT l.id,l.registration_id,l.title,l.ask_cents,l.created_at,CASE WHEN EXISTS(SELECT 1 FROM ajine_private.skin_lab_bids b WHERE b.listing_id=l.id AND b.released_at IS NOT NULL) THEN 'test_completed' WHEN EXISTS(SELECT 1 FROM ajine_private.skin_lab_bids b WHERE b.listing_id=l.id AND b.held_at IS NOT NULL) THEN 'held' WHEN l.withdrawn_at IS NOT NULL THEN 'removed' WHEN EXISTS(SELECT 1 FROM ajine_private.skin_lab_bids b WHERE b.listing_id=l.id AND b.status='accepted') THEN 'reserved' ELSE 'active' END AS status,(SELECT count(*)::int FROM ajine_private.skin_lab_bids b WHERE b.listing_id=l.id AND b.status='pending') AS pending_offers FROM ajine_private.skin_lab_listings l WHERE l.seller_id=$1 ORDER BY l.created_at DESC`,[accountId])).rows;
   return {listings,offers:offers.map(({contact_envelope,...o})=>({...o,seller_contact:contact_envelope?openContact(contact_envelope,o.id,accountId):null})),postings};
  }
  await db.query('BEGIN');
  try{
   let notice=null;let receipts=[];
   if(body.action==='list'){
    const item=registeredAlbum;
    if(!item||![item.registrationId,item.albumId,item.copyNumber].every(v=>['string','number'].includes(typeof v)&&String(v).trim().length>0&&String(v).length<=256))throw Error('INVALID_ASSET');
    // readProvenanceAlbums has already validated the caller's current registered ownership.
    // Release a previous seller's listing only after that buyer's Polygon transfer is confirmed.
    await retireConfirmedTransferredListing(db,item.registrationId,accountId);
    const title=(item.albumTitle||item.albumId)+' — Copy '+item.copyNumber;
    const inserted=await db.query('INSERT INTO ajine_private.skin_lab_listings(id,seller_id,title,ask_cents,registration_id,album_id,copy_number) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (registration_id) WHERE withdrawn_at IS NULL AND registration_id IS NOT NULL DO NOTHING RETURNING id',[randomUUID(),accountId,title,cents(body.amount),String(item.registrationId),String(item.albumId),String(item.copyNumber)]);
    if(!inserted.rowCount)throw Error('ASSET_ALREADY_LISTED');
   }else if(['edit','remove'].includes(body.action)&&uuid.test(body.id||'')){
    const l=(await db.query('SELECT * FROM ajine_private.skin_lab_listings WHERE id=$1 AND seller_id=$2 FOR UPDATE',[body.id,accountId])).rows[0];
    if(!l||l.withdrawn_at)throw Error('INVALID_LISTING');
    const blocked=(await db.query("SELECT 1 FROM ajine_private.skin_lab_bids WHERE listing_id=$1 AND status IN ('pending','accepted') LIMIT 1",[l.id])).rows.length;
    if(blocked)throw Error('RESOLVE_OFFERS_FIRST');
    if(body.action==='edit')await db.query('UPDATE ajine_private.skin_lab_listings SET ask_cents=$2 WHERE id=$1',[l.id,cents(body.amount)]);
    else await db.query('UPDATE ajine_private.skin_lab_listings SET withdrawn_at=now() WHERE id=$1',[l.id]);
   }else if(body.action==='bid'&&uuid.test(body.id||'')){
    const l=(await db.query('SELECT * FROM ajine_private.skin_lab_listings WHERE id=$1 FOR UPDATE',[body.id])).rows[0];
    if(!l||!l.registration_id||l.withdrawn_at||l.seller_id===accountId)throw Error('INVALID_LISTING');
    if((await db.query("SELECT 1 FROM ajine_private.skin_lab_bids WHERE listing_id=$1 AND status='accepted'",[l.id])).rowCount)throw Error('LISTING_RESERVED');
    const id=randomUUID();
    await db.query('INSERT INTO ajine_private.skin_lab_bids(id,listing_id,buyer_id,bid_cents) VALUES($1,$2,$3,$4)',[id,l.id,accountId,cents(body.amount)]);
    notice={id:'skin-lab-offer-'+id,bid:id,recipient:l.seller_id,kind:'offer'};
   }else if(body.action==='ready'&&uuid.test(body.id||'')){
    if(body.confirmed!==true)throw Error('READINESS_CONFIRMATION_REQUIRED');
    const l=(await db.query('SELECT l.* FROM ajine_private.skin_lab_listings l JOIN ajine_private.skin_lab_bids b ON b.listing_id=l.id WHERE b.id=$1 AND b.buyer_id=$2 FOR UPDATE OF l',[body.id,accountId])).rows[0];
    if(!l||!l.registration_id||l.withdrawn_at)throw Error('INVALID_LISTING');
    const b=(await db.query("UPDATE ajine_private.skin_lab_bids SET buyer_ready_at=COALESCE(buyer_ready_at,now()) WHERE id=$1 AND buyer_id=$2 AND status='accepted' RETURNING id",[body.id,accountId])).rows[0];
    if(!b)throw Error('INVALID_OFFER');
   }else if(['prepare','payment_sent','payment_not_received','release'].includes(body.action)&&uuid.test(body.id||'')){
    if(body.confirmed!==true)throw Error('TRANSFER_CONFIRMATION_REQUIRED');
    const l=(await db.query('SELECT l.* FROM ajine_private.skin_lab_listings l JOIN ajine_private.skin_lab_bids b ON b.listing_id=l.id WHERE b.id=$1 FOR UPDATE OF l',[body.id])).rows[0];
    if(!l||!l.registration_id||l.withdrawn_at)throw Error('INVALID_LISTING');
    const bid=(await db.query("SELECT * FROM ajine_private.skin_lab_bids WHERE id=$1 AND status='accepted' FOR UPDATE",[body.id])).rows[0];
    if(!bid||bid.released_at||!bid.buyer_ready_at)throw Error('INVALID_TRANSFER_STATE');
    const buyerAction=body.action==='payment_sent';
    if(accountId!==(buyerAction?bid.buyer_id:l.seller_id))throw Error('INVALID_OFFER');
    if(body.action==='prepare'){
     if(bid.held_at)throw Error('INVALID_TRANSFER_STATE');
     await db.query('UPDATE ajine_private.skin_lab_bids SET held_at=now() WHERE id=$1',[bid.id]);
    }else{
     if(!bid.held_at)throw Error('INVALID_TRANSFER_STATE');
     if(buyerAction)await db.query('UPDATE ajine_private.skin_lab_bids SET payment_sent_at=COALESCE(payment_sent_at,now()) WHERE id=$1',[bid.id]);
     else{
      if(!bid.payment_sent_at)throw Error('INVALID_TRANSFER_STATE');
      if(body.action==='payment_not_received')await db.query('UPDATE ajine_private.skin_lab_bids SET payment_not_received_at=now() WHERE id=$1',[bid.id]);
      else {
       const released=(await db.query('UPDATE ajine_private.skin_lab_bids SET released_at=now() WHERE id=$1 RETURNING released_at',[bid.id])).rows[0];
       await db.query('INSERT INTO ajine_private.skin_lab_polygon_transfers(bid_id,listing_id,registration_id,album_id,copy_number,seller_id,buyer_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[bid.id,l.id,l.registration_id,l.album_id,l.copy_number,l.seller_id,bid.buyer_id]);
       for(const [role,recipient] of [['buyer',bid.buyer_id],['seller',l.seller_id]]){
        const n={id:'skin-lab-transfer-'+role+'-'+bid.id,bid:bid.id,recipient,kind:'transfer_'+role,title:l.title,amount:bid.bid_cents,date:released.released_at};
        await db.query('INSERT INTO ajine_private.skin_lab_mail(id,bid_id,recipient_id,kind) VALUES($1,$2,$3,$4)',[n.id,n.bid,n.recipient,n.kind]);
        receipts.push(n);
       }
      }
     }
    }
   }else if(body.action==='cancel'&&uuid.test(body.id||'')){
    if(body.noOutstandingPaymentOrTransfer!==true)throw Error('CANCEL_CONFIRMATION_REQUIRED');
    const l=(await db.query('SELECT * FROM ajine_private.skin_lab_listings WHERE id=$1 AND seller_id=$2 FOR UPDATE',[body.id,accountId])).rows[0];
    if(!l||l.withdrawn_at)throw Error('INVALID_LISTING');
    const b=(await db.query("UPDATE ajine_private.skin_lab_bids SET status='cancelled',cancelled_at=now(),contact_envelope=NULL WHERE listing_id=$1 AND status='accepted' AND held_at IS NULL RETURNING id,buyer_id",[l.id])).rows[0];
    if(!b)throw Error('INVALID_OFFER');
    notice={id:'skin-lab-cancel-'+b.id,bid:b.id,recipient:b.buyer_id,kind:'cancellation'};
   }else if(body.action==='respond'&&uuid.test(body.id||'')&&['accepted','declined'].includes(body.decision)){
    const l=(await db.query("SELECT l.* FROM ajine_private.skin_lab_listings l JOIN ajine_private.skin_lab_bids b ON b.listing_id=l.id WHERE b.id=$1 AND l.seller_id=$2 FOR UPDATE OF l",[body.id,accountId])).rows[0];
    if(!l||l.withdrawn_at)throw Error('INVALID_LISTING');
    let contact='';
    if(body.decision==='accepted'){
     if((await db.query("SELECT 1 FROM ajine_private.skin_lab_bids WHERE listing_id=$1 AND status='accepted'",[l.id])).rowCount)throw Error('LISTING_RESERVED');
     const method=body.contactMethod;
     if(body.consent!==true||!['email','phone','both'].includes(method))throw Error('CONTACT_CONSENT_REQUIRED');
     const email=typeof body.contactEmail==='string'?body.contactEmail.trim():'';
     const phone=typeof body.contactPhone==='string'?body.contactPhone.trim():'';
     if(method!=='phone'&&(email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||/[\r\n]/.test(email)))throw Error('INVALID_CONTACT_EMAIL');
     if(method!=='email'&&(!/^\+?[0-9 ()-]{7,25}$/.test(phone)||phone.replace(/\D/g,'').length<7))throw Error('INVALID_CONTACT_PHONE');
     contact=[method!=='phone'?'Email: '+email:'',method!=='email'?'Cell phone: '+phone:''].filter(Boolean).join('\n');
    }
    const b=(await db.query(`UPDATE ajine_private.skin_lab_bids b SET status=$3 FROM ajine_private.skin_lab_listings l WHERE b.id=$1 AND b.listing_id=l.id AND l.seller_id=$2 AND b.status='pending' RETURNING b.*`,[body.id,accountId,body.decision])).rows[0];
    if(!b)throw Error('INVALID_OFFER');
    if(body.decision==='accepted')await db.query('UPDATE ajine_private.skin_lab_bids SET contact_envelope=$2,contact_consented_at=now() WHERE id=$1',[b.id,sealContact(contact,b.id,b.buyer_id)]);
    notice={id:'skin-lab-response-'+b.id,bid:b.id,recipient:b.buyer_id,kind:'response',decision:body.decision,contact,amount:b.bid_cents};
   }else throw Error('INVALID_ACTION');
   if(notice)await db.query('INSERT INTO ajine_private.skin_lab_mail(id,bid_id,recipient_id,kind) VALUES($1,$2,$3,$4)',[notice.id,notice.bid,notice.recipient,notice.kind]);
   await db.query('COMMIT');return {notice,receipts};
  }catch(e){await db.query('ROLLBACK');throw e;}
 });
 if(result.receipts?.length){
  const statuses=await Promise.all(result.receipts.map(async n=>{
   try{
    const customer=await resolveLabRecipient(n.recipient);
    const sent=await sendMarketplaceEmail({recipient:customer.email,subject:'AJINE TEST: Ownership Transfer Confirmation',body:[n.kind==='transfer_buyer'?'Your test album copy is now in My Collection.':'Your test album copy has been transferred out of My Collection.',n.title,'Agreed test price: USD '+(n.amount/100).toFixed(2),'Transfer date (UTC): '+new Date(n.date).toISOString(),'Test transfer reference: '+n.bid,'Open My Collection in the Provenance App.','Sandbox only. No real payment, Directus ownership change or Polygon transfer occurred.'].join('\n'),noticeId:n.id});
    if(!sent.accepted)throw Error('MAIL_FAILED');
    await withMarketplaceDatabase(db=>db.query('UPDATE ajine_private.skin_lab_mail SET accepted_at=now() WHERE id=$1',[n.id]));
    return 'provider_accepted';
   }catch{return 'pending';}
  }));
  return {ok:true,email:statuses.every(s=>s==='provider_accepted')?'provider_accepted':'pending'};
 }
 if(!result.notice)return {...result,ok:true};
 const n=result.notice;
 try{
  const customer=await resolveLabRecipient(n.recipient);
  const sent=await sendMarketplaceEmail({recipient:customer.email,subject:n.kind==='cancellation'?'AJINE TEST: Agreement cancelled':n.kind==='offer'?'AJINE TEST: New buyer offer':'AJINE TEST: Seller response',body:n.kind==='cancellation'?'The seller cancelled the test agreement and relisted the item. Review your Buyer Inbox. No payment or transfer occurred.':n.kind==='offer'?'A buyer submitted a test bid. Open your Skin marketplace Seller Inbox to review. No payment or transfer occurred.':n.decision==='accepted'?'Your test offer was accepted. Agreed price: USD '+(n.amount/100).toFixed(2)+'\nOpen your Buyer Inbox for seller contact information.\nNo payment or transfer occurred.':'Your test offer was declined. No payment or transfer occurred.',noticeId:n.id});
  if(!sent.accepted)throw Error('MAIL_FAILED');
  await withMarketplaceDatabase(db=>db.query('UPDATE ajine_private.skin_lab_mail SET accepted_at=now() WHERE id=$1',[n.id]));
  return {ok:true,email:'provider_accepted'};
 }catch{return {ok:true,email:'pending'};}
}
