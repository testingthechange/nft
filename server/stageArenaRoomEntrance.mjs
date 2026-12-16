import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {verifyCampaign,verifyJournal} from './stageArenaMacroPurchaseOrder.mjs';
import {verifyArenaMacroStage,buildArenaRoomProducts} from './arenaRoomEntrancePolicy.mjs';
import {arenaStageReserveEntry} from './arenaRoomStageRef.mjs';
import {addEntry,checkExisting,verifyBalances} from './arenaMicroRoomAccounting.mjs';

const read=async(db,q,p=[]) => (await db.query(q,p)).rows;

// A complete room product is an edition/copy and a verified Macro product,
// not a customer allocation or a rendered/minted NFT. No new Macro draw.
export async function stageArenaRoomEntrance(db,{source,apply=false,env=process.env,random}={}){
 const order=source?.order,s=order?.microEdition;
 if(typeof apply!=='boolean'||(apply&&env.AJINE_ARENA_ROOM_STAGE_ENABLED!=='true')||!order||!s||source.microEvidence?.roomCopies!==0||!Number.isSafeInteger(source.microEvidence.otherCopies)||source.microEvidence.otherCopies<0)throw Error('ARENA_ROOM_STAGE_NOT_AUTHORIZED');
 await db.query('BEGIN');
 try{
  if((await read(db,'SELECT current_database() AS name'))[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  // Same lock order as Macro stage and an exclusive edition lock before Micro writes.
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  await verifyCampaign(db,source);
  await db.query('SELECT id FROM public."Edition_Micro" WHERE id=$1 FOR UPDATE',[s.editionId]);
  const macroRows=await read(db,'SELECT receipt FROM ajine_private.arena_macro_po_receipts WHERE purchase_order_id=$1 AND album_id=$2 FOR SHARE',[order.purchaseOrderId,order.albumId]);
  if(macroRows.length!==1)throw Error('ARENA_ROOM_MACRO_RECEIPT_REQUIRED');
  const macro=macroRows[0].receipt,{plan,cards,prefixes}=verifyArenaMacroStage(order,macro);
  const ledger=await verifyJournal(db,'ajine_private.macro_official_journal',prefixes,cards);
  if(!isDeepStrictEqual(ledger,macro.journal))throw Error('ARENA_ROOM_MACRO_JOURNAL_MISMATCH');
  const roots=await read(db,`SELECT source_reference,transaction_id,card_serial_id FROM ajine_private.collection1_inventory_journal
   WHERE event_type='PRINT_CONFIRMED' AND account_code='INVENTORY_ASSET' AND (left(source_reference,length($1::text))=$1 OR left(source_reference,length($2::text))=$2)`,prefixes);
  const rootMap=new Map(roots.map(r=>[r.source_reference,r]));
  if(roots.length!==cards.length||rootMap.size!==cards.length||cards.some(c=>rootMap.get(c.requestId)?.transaction_id!==c.transactionId||rootMap.get(c.requestId)?.card_serial_id!==c.rootSerial))throw Error('ARENA_ROOM_MACRO_ROOT_MISMATCH');
  const saved=await read(db,'SELECT purchase_order_id,receipt FROM ajine_private.arena_room_entrance_receipts WHERE album_id=$1 FOR UPDATE',[order.albumId]);
  if(saved.length>1||saved.some(r=>r.purchase_order_id!==order.purchaseOrderId))throw Error('ARENA_ROOM_RECEIPT_CONFLICT');
  const prior=saved[0]?.receipt,replayed=!!prior;
  const rules=await read(db,'SELECT album_id,campaign_id,enabled,rarity,start_copy,end_copy FROM public."Album_Edition_Rules" WHERE album_id=$1 AND enabled=true ORDER BY start_copy LIMIT 100 FOR SHARE',[order.albumId]);
  const products=buildArenaRoomProducts(order,macro,rules,{random,priorProducts:prior?.products});
  const receipt={schema:'arena.room-entrance.v1',purchaseOrderId:order.purchaseOrderId,albumId:order.albumId,manifestId:order.manifestId,
   microEdition:s,copyRange:order.reservedCopyRange,...plan,products,macroJournal:ledger,microJournal:{lines:plan.roomQuantity*2,debits:plan.roomQuantity,credits:plan.roomQuantity},
   microReserved:true,roomReady:true,distributionAuthorized:false,customerAssigned:false,minted:false};
  if(replayed&&!isDeepStrictEqual(prior,receipt))throw Error('ARENA_ROOM_RECEIPT_REPLAY_CONFLICT');
  const inv=await read(db,'SELECT * FROM public."Micro_Inventory" WHERE album_edition=$1 FOR UPDATE',[s.editionId]);
  if(inv.length>1)throw Error('ARENA_MICRO_INVENTORY_DUPLICATE');
  let b=inv[0];const stamp=new Date();
  if(!b){
   if(source.microEvidence.otherCopies!==0||order.reservedCopyRange.first!==s.firstCopy||replayed)throw Error('ARENA_MICRO_OPENING_REVIEW_REQUIRED');
   const [counts]=await read(db,`SELECT (SELECT count(*)::int FROM public."Micro_Journal" WHERE album_edition=$1) AS journal,(SELECT count(*)::int FROM public."Micro_Ledger" WHERE album_edition=$1) AS ledger,(SELECT count(*)::int FROM public."Micro_Copy_Log" WHERE album_edition=$1) AS copies`,[s.editionId]);
   if(!counts||Object.values(counts).some(n=>n!==0))throw Error('ARENA_MICRO_OPENING_HISTORY_CONFLICT');
   b={id:randomUUID(),edition_quantity:s.quantity,available_copies:s.quantity,reserved_copies:0,issued_copies:0,held_copies:0};
   await addEntry(db,s,{eventRef:'micro-v2:edition-opening:'+s.editionId,eventType:'opening_supply',sourceChannel:'edition',sourceReference:'Edition_Micro:'+s.editionId,quantity:s.quantity,postings:[['available',s.quantity,0,s.quantity],['edition_supply',0,s.quantity,s.quantity]]},stamp);
   await db.query('INSERT INTO public."Micro_Inventory"(id,album_edition,edition_quantity,available_copies,reserved_copies,issued_copies,held_copies,as_of) VALUES($1,$2,$3,$3,0,0,0,$4)',[b.id,s.editionId,s.quantity,stamp]);
  }
  await verifyBalances(db,s,b);
  const entries=products.map(p=>arenaStageReserveEntry(order,p.micro.copyNumber));
  const copyLog=()=>read(db,'SELECT event_ref,copy_number,event_type,source_channel FROM public."Micro_Copy_Log" WHERE album_edition=$1 AND copy_number BETWEEN $2 AND $3 ORDER BY copy_number',[s.editionId,order.reservedCopyRange.first,order.reservedCopyRange.last]);
  const previousLogs=await copyLog();
  const matches=rows=>rows.length===entries.length&&rows.every((r,i)=>r.copy_number===entries[i].copyNumber&&r.event_ref===entries[i].eventRef&&r.event_type==='arena_reserved'&&r.source_channel==='arena');
  if(replayed){
   if(!matches(previousLogs)||b.reserved_copies<entries.length)throw Error('ARENA_ROOM_MICRO_REPLAY_CONFLICT');
  }else{
   if(previousLogs.length)throw Error('ARENA_ROOM_MICRO_COPY_LOG_CONFLICT');
   if(b.available_copies<entries.length)throw Error('ARENA_MICRO_INSUFFICIENT_AVAILABLE');
   for(const e of entries){
    b.available_copies--;b.reserved_copies++;
    await addEntry(db,s,{...e,quantity:1,postings:[['reserved',1,0,b.reserved_copies],['available',0,1,b.available_copies]]},stamp);
   }
   const updated=await read(db,'UPDATE public."Micro_Inventory" SET available_copies=$2,reserved_copies=$3,as_of=$4 WHERE id=$1 RETURNING *',[b.id,b.available_copies,b.reserved_copies,stamp]);
   if(updated.length!==1||['available_copies','reserved_copies','issued_copies','held_copies','edition_quantity'].some(k=>updated[0][k]!==b[k]))throw Error('ARENA_ROOM_MICRO_POST_READBACK_FAILED');
   await verifyBalances(db,s,updated[0]);
   if(!matches(await copyLog()))throw Error('ARENA_ROOM_MICRO_POST_READBACK_FAILED');
  }
  for(const e of entries)await checkExisting(db,s,e);
  if(!replayed){
   await db.query("SELECT set_config('ajine.arena_room_entrance_receipt','yes',true)");
   const rows=await read(db,'INSERT INTO ajine_private.arena_room_entrance_receipts(purchase_order_id,album_id,receipt) VALUES($1,$2,$3::jsonb) RETURNING receipt',[order.purchaseOrderId,order.albumId,JSON.stringify(receipt)]);
   if(rows.length!==1||!isDeepStrictEqual(rows[0].receipt,receipt))throw Error('ARENA_ROOM_RECEIPT_READBACK_FAILED');
  }
  await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  await db.query(apply?'COMMIT':'ROLLBACK');
  return {albumId:order.albumId,purchaseOrderId:order.purchaseOrderId,...plan,microReserved:entries.length,microJournal:receipt.microJournal,macroJournal:ledger,roomReady:apply,receiptCommitted:apply,replayed,rolledBack:!apply,inventoryChanged:apply&&!replayed,distributionAuthorized:false,customerAssigned:false,minted:false};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
