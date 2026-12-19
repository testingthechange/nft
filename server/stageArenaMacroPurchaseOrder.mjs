import {isDeepStrictEqual} from 'node:util';
import {planSealedArenaPurchaseOrder} from './readSealedArenaPurchaseOrder.mjs';
import {selectAvailableCollection1Candidate} from './macro/collection1AvailableSelector.mjs';
import {recordCollection1MacroPrint} from './macro/collection1JournalWriter.mjs';
import {resolveMacroProductForRoot} from './macro/macroReplacementProduct.mjs';
import {confirmSecondChanceMacroOrderInTransaction} from './macro/confirmSecondChanceMacroOrder.mjs';
import {refreshArenaMacroReports} from './macro/arenaMacroReports.mjs';

const read=async(db,q,p=[]) => (await db.query(q,p)).rows;
const hash=v=>/^[a-f0-9]{64}$/.test(v??'');
const text=v=>typeof v==='string'&&v.length>0;
async function verifyCampaign(db,{order:o,priceCents}){
 const s=o.microEdition;
 // Lock and read the live campaign + edition, rather than trusting a stale PO
 // or passing Edition into either inventory selection engine.
 const rows=await read(db,`SELECT e.id AS edition_id,e.edition_number,e.edition_quantity,e.first_copy_number AS edition_first,e.last_copy_number AS edition_last,e.backside_color,
 a.album_id,a.manifest_id,a.current_pool_size,a.campaign_ceiling,a.first_copy_number,a.last_copy_number,a.prepaid_price_cents,a.release_type,a.release_mode,a.status,a.schedule_hold,a.release_at,a.album_release_at
 FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign WHERE e.id=$1 FOR SHARE OF e,a`,[s.editionId]);
 const r=rows[0];
 if(rows.length!==1||r.album_id!==o.albumId||r.manifest_id!==o.manifestId||r.release_type!=='arena'||r.release_mode!=='scheduled'||r.status!=='published'||r.schedule_hold!==false||
  r.edition_id!==s.editionId||r.edition_number!==s.editionNumber||r.edition_quantity!==s.quantity||r.edition_first!==s.firstCopy||r.edition_last!==s.lastCopy||r.backside_color!==s.backsideColor||
  r.current_pool_size!==o.roomCapacity||r.campaign_ceiling!==o.reservedCopyQuantity||r.first_copy_number!==o.reservedCopyRange.first||r.last_copy_number!==o.reservedCopyRange.last||
  r.prepaid_price_cents!==priceCents||new Date(r.release_at).toISOString()!==o.dropAt||!r.album_release_at||Date.parse(r.album_release_at)>Date.parse(o.dropAt))throw Error('ARENA_PO_CAMPAIGN_MISMATCH');
}
async function stock(db){
 const [r]=await read(db,`SELECT coalesce(sum(net_units),0)::bigint AS n FROM ajine_private.macro_official_ledger WHERE accounting_scope='collection1_serial_inventory' AND account_code='INVENTORY_ASSET'`);
 const n=Number(r?.n);if(!Number.isSafeInteger(n)||n<0||n>40000000)throw Error('ARENA_PO_STOCK_INVALID');
 return n;
}
const outflows=async(db,prefix)=>read(db,`SELECT source_reference,transaction_id,release_code,character_code,rarity_tier,card_serial_id FROM ajine_private.collection1_inventory_journal
 WHERE event_type='PRINT_CONFIRMED' AND account_code='INVENTORY_ASSET' AND left(source_reference,length($1::text))=$1`,[prefix]);
function evidence({candidate,product,artwork,receipt,requestId}){
 return {requestId,transactionId:receipt.transactionId,rootSerial:candidate.cardSerialId,serial:product.cardSerialId,
  collectionCode:product.collectionCode,releaseCode:product.releaseCode,characterCode:product.characterCode,rarityTier:product.rarityTier,macroIntakeRarity:product.macroIntakeRarity,
  frontArtwork:artwork.frontArtwork,backArtwork:artwork.backArtwork,pairSha256:artwork.pairSha256,frontSha256:artwork.frontSha256,backSha256:artwork.backSha256};
}
function verifyCard(c){
 if(!['requestId','transactionId','rootSerial','serial','collectionCode','releaseCode','characterCode','rarityTier','macroIntakeRarity','frontArtwork','backArtwork'].every(k=>text(c?.[k]))||
  !['pairSha256','frontSha256','backSha256'].every(k=>hash(c[k])))throw Error('ARENA_PO_ARTWORK_EVIDENCE_REQUIRED');
}
async function verifyJournal(db,table,prefixes,cards){
 // Only the two fixed, internal names can be used here.
 if(!['ajine_private.macro_official_journal','public."Macro_Journal"'].includes(table))throw Error('ARENA_PO_JOURNAL_TABLE_INVALID');
 const rows=await read(db,`SELECT source_reference,transaction_id,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units::int,credit_units::int FROM ${table}
 WHERE accounting_scope='collection1_serial_inventory' AND (left(source_reference,length($1::text))=$1 OR left(source_reference,length($2::text))=$2)`,prefixes);
 if(rows.length!==cards.length*2)throw Error('ARENA_PO_JOURNAL_COUNT_MISMATCH');
 const map=new Map();
 for(const r of rows){if(!map.has(r.source_reference))map.set(r.source_reference,[]);map.get(r.source_reference).push(r);}
 for(const c of cards){
  const r=map.get(c.requestId),kind=c.requestId.startsWith(prefixes[0])?'PRINT_CONFIRMED':c.requestId.startsWith(prefixes[1]+'base:')?'SECOND_CHANCE_BASE_CONFIRMED':'SECOND_CHANCE_BONUS_CONFIRMED';
  if(r?.length!==2||r.some(x=>x.transaction_id!==c.transactionId||x.event_type!==kind||x.collection_code!==c.collectionCode||x.release_ref!==c.releaseCode||x.character_code!==c.characterCode||x.rarity_tier!==c.rarityTier)||
   !r.some(x=>x.account_code==='PRINTED_CARDS'&&x.debit_units===1&&x.credit_units===0)||!r.some(x=>x.account_code==='INVENTORY_ASSET'&&x.debit_units===0&&x.credit_units===1))throw Error('ARENA_PO_JOURNAL_POSTING_MISMATCH');
 }
 return {lines:rows.length,debits:cards.length,credits:cards.length};
}

// Dedicated idle NFT client. All Macro original cards, SC base/bonus pairs,
// authoritative journal, Directus reports and receipt commit together or none.
// This is NOT a Micro allocation, distribution, registration or mint authority.
export async function stageArenaMacroPurchaseOrder(db,{source,secret,apply=false,env=process.env}={}){
 const order=source?.order,plan=planSealedArenaPurchaseOrder(order);
 if(typeof secret!=='string'||secret.length<32||typeof apply!=='boolean'||(apply&&env.AJINE_ARENA_MACRO_PO_ENABLED!=='true'))throw Error('ARENA_PO_EXECUTION_DISABLED');
 const roomId=(apply?'':'ROLLBACK-')+order.purchaseOrderId;
 const originalPrefix='arena-macro-po:'+roomId+':original:',secondPrefix='second-chance-room:'+roomId+':';
 await db.query('BEGIN');
 try{
  if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  await verifyCampaign(db,source);
  const found=await read(db,'SELECT purchase_order_id,receipt FROM ajine_private.arena_macro_po_receipts WHERE album_id=$1 FOR UPDATE',[order.albumId]);
  if(found.length>1||found.some(r=>r.purchase_order_id!==order.purchaseOrderId))throw Error('ARENA_MACRO_PO_RECEIPT_CONFLICT');
  const previous=found[0]?.receipt,replay=!!previous;
  // Hold legacy paid orders before printing if their promised paired allocations are disabled.
  if(apply&&!replay&&plan.secondChanceCount>0&&env.AJINE_SECOND_CHANCE_ENABLED!=='true')throw Error('SECOND_CHANCE_DISABLED');
  if(replay&&!apply)throw Error('ARENA_MACRO_PO_ALREADY_STAGED');
  const before=await stock(db);
  if(!replay&&before<plan.macroQuantity)throw Error('ARENA_PO_INSUFFICIENT_MACRO');
  const oldOriginal=await outflows(db,originalPrefix),oldSecond=await outflows(db,secondPrefix);
  const prior=new Map(oldOriginal.map(r=>[r.source_reference,r]));
  if((!replay&&(oldOriginal.length||oldSecond.length))||(replay&&(oldOriginal.length!==plan.originalCount||prior.size!==plan.originalCount||oldSecond.length!==2*plan.secondChanceCount)))throw Error('ARENA_PO_PARTIAL_JOURNAL');
  const originals=[];
  for(let i=0;i<plan.originalCount;i++){
   const requestId=originalPrefix+i,p=prior.get(requestId);
   if(replay&&!p)throw Error('ARENA_PO_ORIGINAL_MISSING');
   const candidate=p?{collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:p.release_code,characterCode:p.character_code,rarityTier:p.rarity_tier,cardSerialId:p.card_serial_id}:await selectAvailableCollection1Candidate({db});
   const {product,artwork}=await resolveMacroProductForRoot(db,candidate);
   const receipt=await recordCollection1MacroPrint(db,{requestId,candidate});
   if(receipt.recorded!==true||receipt.replayed!==replay||receipt.cardSerialId!==candidate.cardSerialId||(p&&receipt.transactionId!==p.transaction_id))throw Error('ARENA_PO_PRINT_UNCONFIRMED');
   originals.push(evidence({candidate,product,artwork,receipt,requestId}));
  }
  const paired=plan.secondChanceCount?await confirmSecondChanceMacroOrderInTransaction(db,{roomId,count:plan.secondChanceCount,secret,dryRun:!apply,env}):{products:[],cardEvidence:[],replayed:replay};
  if(paired.replayed!==replay||paired.products.length!==plan.secondChanceCount||paired.cardEvidence.length!==2*plan.secondChanceCount)throw Error('ARENA_PO_SECOND_CHANCE_MISMATCH');
  const all=[...originals,...paired.cardEvidence];
  all.forEach(verifyCard);
  for(const k of ['serial','rootSerial','requestId','transactionId'])if(new Set(all.map(c=>c[k])).size!==plan.macroQuantity)throw Error('ARENA_PO_CARD_REUSE');
  const bySerial=new Map(paired.cardEvidence.map(c=>[c.serial,c]));
  const secondChance=paired.products.map(p=>{
   const base=bySerial.get(p.baseCardRef),bonus=bySerial.get(p.bonusCardRef);
   if(!base||!bonus||base.macroIntakeRarity!=='Common'||!/^SC-[A-F0-9]{64}$/.test(p.secondChanceSerial))throw Error('ARENA_PO_SECOND_CHANCE_IDENTITY');
   return {secondChanceSerial:p.secondChanceSerial,base,bonus};
  });
  if(new Set(secondChance.map(p=>p.secondChanceSerial)).size!==plan.secondChanceCount||new Set(secondChance.flatMap(p=>[p.base.serial,p.bonus.serial])).size!==paired.cardEvidence.length)throw Error('ARENA_PO_SECOND_CHANCE_REUSE');
  const rootRows=[...await outflows(db,originalPrefix),...await outflows(db,secondPrefix)];
  const byRequest=new Map(rootRows.map(r=>[r.source_reference,r]));
  if(rootRows.length!==all.length||byRequest.size!==all.length||all.some(c=>{
   const r=byRequest.get(c.requestId);return !r||r.card_serial_id!==c.rootSerial||r.transaction_id!==c.transactionId;
  }))throw Error('ARENA_PO_ROOT_JOURNAL_MISMATCH');
  await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  const journal=await verifyJournal(db,'ajine_private.macro_official_journal',[originalPrefix,secondPrefix],all);
  const currentStock=await stock(db);
  if(currentStock!==before-(replay?0:plan.macroQuantity))throw Error('ARENA_PO_STOCK_MISMATCH');
  const payload={schema:'arena.macro-po-receipt.v1',purchaseOrderId:order.purchaseOrderId,albumId:order.albumId,manifestId:order.manifestId,
   ...plan,originals,secondChance,journal,directusJournalAndLedgerVerified:true,roomDispatched:false,microAllocated:false,distributionAuthorized:false,minted:false};
  if(replay){
   if(!isDeepStrictEqual(previous,payload))throw Error('ARENA_MACRO_PO_REPLAY_CONFLICT');
  }else{
   await refreshArenaMacroReports(db);
   const projected=await verifyJournal(db,'public."Macro_Journal"',[originalPrefix,secondPrefix],all);
   if(!isDeepStrictEqual(journal,projected))throw Error('ARENA_PO_DIRECTUS_JOURNAL_MISMATCH');
   await db.query("SELECT set_config('ajine.arena_macro_po_receipt','yes',true)");
   const saved=await read(db,'INSERT INTO ajine_private.arena_macro_po_receipts(purchase_order_id,album_id,receipt) VALUES($1,$2,$3::jsonb) RETURNING receipt',[order.purchaseOrderId,order.albumId,JSON.stringify(payload)]);
   if(saved.length!==1||!isDeepStrictEqual(saved[0].receipt,payload))throw Error('ARENA_MACRO_PO_RECEIPT_READBACK_FAILED');
  }
  await db.query(apply?'COMMIT':'ROLLBACK');
  return {purchaseOrderId:order.purchaseOrderId,albumId:order.albumId,...plan,journal,directusJournalAndLedgerVerified:true,inventoryChanged:apply&&!replay,replayed:replay,rolledBack:!apply,
   receiptCommitted:apply,roomDispatched:false,microAllocated:false,distributionAuthorized:false,minted:false};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
