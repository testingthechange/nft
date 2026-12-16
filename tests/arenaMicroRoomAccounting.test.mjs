import test from 'node:test';
import {createHash} from 'node:crypto';
import {stageArenaRoomEntrance} from '../server/stageArenaRoomEntrance.mjs';
import {buildArenaRoomProducts} from '../server/arenaRoomEntrancePolicy.mjs';
import assert from 'node:assert/strict';
import {planArenaMicroRoom,postArenaMicroRoom} from '../server/arenaMicroRoomAccounting.mjs';
import {arenaMicroAlbumBackRule,postMicroStandard,readPostedMicroEdition} from '../server/microEditionV2.mjs';
import {prepareArenaEditionGathering} from '../server/arenaEditionAssembly.mjs';
import {buildNftGatheringBoard} from '../server/nftGatheringBoard.mjs';
const edition={editionId:2,editionNumber:2,quantity:10,firstCopy:101,lastCopy:110,backsideColor:'#AABBCC'};
const room={albumId:'ALBUM-BETA-share_123',manifestId:'pub_test',edition,capacity:3,ceiling:3,assignments:[{slotNumber:1,copyNumber:103,paid:true,orderId:'o1'},{slotNumber:2,copyNumber:101,paid:false,orderId:null},{slotNumber:3,copyNumber:102,paid:true,orderId:'o3'}],paidRows:[{slotNumber:1,copyNumber:103,orderId:'o1',registrationId:'51',verified:true,microEdition:edition},{slotNumber:3,copyNumber:102,orderId:'o3',registrationId:'52',verified:true,microEdition:edition}]};
test('room copy range is edition-bound; unsold positions reserved, not issued',()=>{
 const p=planArenaMicroRoom(room);assert.deepEqual([p.first,p.last,p.issued,p.reserved],[101,103,2,1]);assert.deepEqual(p.entries.map(a=>a.eventType),['arena_reserved','arena_issued','arena_issued']);
});
test('rejects crossed edition, duplicate, missing payment, prior overlap and mismatched registration',()=>{
 const variants=[{otherRoomCopies:1},{paidRows:room.paidRows.slice(0,1)},{assignments:room.assignments.map((a,i)=>i===0?{...a,copyNumber:111}:a)},{assignments:room.assignments.map((a,i)=>i===0?{...a,copyNumber:101}:a)},{paidRows:room.paidRows.map((r,i)=>i===0?{...r,microEdition:{...edition,editionId:3}}:r)}];
 for(const patch of variants)assert.throws(()=>planArenaMicroRoom({...room,...patch}),/ARENA_MICRO_/);
});
function fixture(stage){
 let inv=null,journal=[],ledger=[],copies=[],roomReceipts=[],before,failReceipt=false;
 const actual=stage?{albumId:stage.order.albumId,manifestId:stage.order.manifestId,edition:stage.order.microEdition,capacity:stage.order.roomCapacity,ceiling:stage.order.reservedCopyQuantity}:room;
 const s=actual.edition;
 const first=stage?stage.order.reservedCopyRange.first:101,last=stage?stage.order.reservedCopyRange.last:103;
 const macro=stage?.macro;
 const cards=macro?[...macro.originals,...macro.secondChance.flatMap(p=>[p.base,p.bonus])]:[];
 const lines=cards.flatMap(c=>['PRINTED_CARDS','INVENTORY_ASSET'].map(account_code=>({source_reference:c.requestId,transaction_id:c.transactionId,event_type:c.requestId.includes(':base:')?'SECOND_CHANCE_BASE_CONFIRMED':c.requestId.includes(':bonus:')?'SECOND_CHANCE_BONUS_CONFIRMED':'PRINT_CONFIRMED',account_code,collection_code:c.collectionCode,release_ref:c.releaseCode,character_code:c.characterCode,rarity_tier:c.rarityTier,debit_units:account_code==='PRINTED_CARDS'?1:0,credit_units:account_code==='INVENTORY_ASSET'?1:0})));
 const db={query:async(sql,a=[])=>{
  if(sql==='BEGIN'){before=structuredClone({inv,journal,ledger,copies,roomReceipts});return {rows:[]};}
  if(sql==='ROLLBACK'){({inv,journal,ledger,copies,roomReceipts}=before);return {rows:[]};}
  if(sql==='COMMIT')return {rows:[]};
  if(sql.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(sql.includes('pg_advisory_xact_lock')||sql.includes('set_config')||sql==='SET CONSTRAINTS ALL IMMEDIATE')return {rows:[]};
  if(sql.startsWith('SELECT id FROM public."Edition_Micro"'))return {rows:[{id:s.editionId}]};
  if(sql.includes('FROM public."Edition_Micro"')){
   const data={album_id:actual.albumId,manifest_id:actual.manifestId,room_first:first,room_last:last,campaign_ceiling:actual.ceiling,current_pool_size:actual.capacity,release_type:'arena',edition_number:s.editionNumber,edition_quantity:s.quantity,first_copy_number:s.firstCopy,last_copy_number:s.lastCopy,backside_color:s.backsideColor};
   if(sql.includes('e.id AS edition_id'))Object.assign(data,{edition_id:s.editionId,edition_first:s.firstCopy,edition_last:s.lastCopy,first_copy_number:first,last_copy_number:last,release_mode:'scheduled',status:'published',schedule_hold:false,release_at:stage.order.dropAt,album_release_at:stage.order.dropAt,prepaid_price_cents:stage.priceCents});
   return {rows:[data]};
  }
  if(sql.includes('FROM ajine_private.arena_macro_po_receipts'))return {rows:stage?.macro?[{receipt:stage.macro}]:[]};
  if(sql.includes('FROM ajine_private.macro_official_journal'))return {rows:lines};
  if(sql.includes('FROM ajine_private.collection1_inventory_journal'))return {rows:cards.map(c=>({source_reference:c.requestId,transaction_id:c.transactionId,card_serial_id:c.rootSerial}))};
  if(sql.includes('FROM public."Album_Edition_Rules"'))return {rows:stage.rules};
  if(sql.includes('FROM ajine_private.arena_room_entrance_receipts'))return {rows:roomReceipts};
  if(sql.startsWith('INSERT INTO ajine_private.arena_room_entrance_receipts')){
   if(failReceipt)throw Error('RECEIPT_TEST_FAILURE');
   const row={purchase_order_id:a[0],receipt:JSON.parse(a[2])};roomReceipts.push(row);return {rows:[row]};
  }
  if(sql.startsWith('SELECT * FROM public."Micro_Inventory"'))return {rows:inv?[{...inv}]:[]};
  if(sql.startsWith('SELECT (SELECT count'))return {rows:[{journal:journal.length,ledger:ledger.length,copies:copies.length}]};
  if(sql.startsWith('INSERT INTO public."Micro_Journal"')){journal.push({id:a[0],event_ref:a[2],event_type:a[3],source_channel:a[4],quantity:a[5],source_reference:a[6]});return {rows:[]};}
  if(sql.startsWith('INSERT INTO public."Micro_Ledger"')){ledger.push({journal_entry:a[2],account:a[4],debit_units:a[5],credit_units:a[6]});return {rows:[]};}
  if(sql.startsWith('INSERT INTO public."Micro_Copy_Log"')){copies.push({event_ref:a[2],copy_number:a[3],event_type:a[4],source_channel:a[5]});return {rows:[]};}
  if(sql.startsWith('INSERT INTO public."Micro_Inventory"')){inv={id:a[0],edition_quantity:a[2],available_copies:a[2],reserved_copies:0,issued_copies:0,held_copies:0};return {rows:[]};}
  if(sql.startsWith('SELECT account,sum')){const sums=new Map;for(const x of ledger){const y=sums.get(x.account)??{account:x.account,debits:0,credits:0};y.debits+=x.debit_units;y.credits+=x.credit_units;sums.set(x.account,y);}return {rows:[...sums.values()]};}
  if(sql.startsWith('SELECT count(*)::int AS n FROM (SELECT'))return {rows:[{n:journal.filter(j=>{const lines=ledger.filter(l=>l.journal_entry===j.id);return lines.reduce((s,l)=>s+l.debit_units,0)!==j.quantity||lines.reduce((s,l)=>s+l.credit_units,0)!==j.quantity;}).length}]};
  if(sql.startsWith('SELECT event_ref,copy_number'))return {rows:copies.filter(x=>a.length===2?x.copy_number===a[1]:x.copy_number>=a[1]&&x.copy_number<=a[2]).sort((a,b)=>a.copy_number-b.copy_number)};
  if(sql.startsWith('UPDATE public."Micro_Inventory"')){inv=sql.includes('SET available_copies=$2,reserved_copies=$3')?{...inv,available_copies:a[1],reserved_copies:a[2]}:{...inv,available_copies:a[1],issued_copies:a[2],reserved_copies:a[3]};return {rows:[{...inv}]};}
  if(sql.startsWith('SELECT id,quantity'))return {rows:journal.filter(j=>j.event_ref===a[1])};
  if(sql.startsWith('SELECT account,debit_units'))return {rows:ledger.filter(l=>l.journal_entry===a[1])};
  if(sql==='BEGIN READ ONLY')return {rows:[]};
  throw Error('unexpected SQL: '+sql);
 },end:async()=>{}};
 return {db,set failReceipt(v){failReceipt=v},state:()=>({inv,journal,ledger,copies,roomReceipts})};
}
test('balanced opening and atomic room posting; rollback is default and retries do not double issue',async()=>{
 const f=fixture();const dry=await postArenaMicroRoom(f.db,{room});assert.equal(dry.rolledBack,true);assert.equal(f.state().inv,null);
 const env={AJINE_CONFIRM_ARENA_MICRO_ROOM:'YES'};
 const first=await postArenaMicroRoom(f.db,{room,dryRun:false,env});assert.equal(first.balanced,true);const s=f.state();
 assert.deepEqual([s.inv.available_copies,s.inv.issued_copies,s.inv.reserved_copies,s.journal.length,s.ledger.length,s.copies.length],[7,2,1,4,8,3]);
 assert.equal(s.ledger.reduce((n,l)=>n+l.debit_units-l.credit_units,0),0);
 const replay=await postArenaMicroRoom(f.db,{room,dryRun:false,env});assert.equal(replay.replayed,true);assert.equal(replay.inventoryChanged,false);assert.equal(f.state().journal.length,4);
 await assert.rejects(postArenaMicroRoom(f.db,{room:{...room,paidRows:room.paidRows.map((r,i)=>i? r:{...r,registrationId:'99'})},dryRun:false,env}),/COPY_LOG_CONFLICT/);
});
test('Arena cannot enter Standard issuance; Edition determines back color/quantity while configured rarity survives',async()=>{
 const ev={verified:true,source:'commercial-postgres-readback',registrationVerified:true,ownershipVerified:true,paymentRecordMatched:true,albumId:room.albumId,registrationId:'51',copyNumber:'COPY-BETA-103',microEdition:edition,arena:{slotNumber:1}};
 await assert.rejects(postMicroStandard(ev,{connect:()=>{throw Error('UNEXPECTED_CONNECTION')}}),/ARENA_ROOM_POST_REQUIRED/);
 const s={...edition,copyNumber:103};
 const rule=arenaMicroAlbumBackRule(ev,s,[{album_id:room.albumId,enabled:true,start_copy:103,end_copy:103,rarity:'Rare'}]);
 assert.deepEqual([rule.edition,rule.edition_quantity,rule.background_color_hex,rule.rarity],['Edition II',10,'#AABBCC','Rare']);
 assert.throws(()=>arenaMicroAlbumBackRule(ev,s,[]),/RARITY_RULE_REQUIRED/);
 const board=buildNftGatheringBoard({verifiedRegistration:{verified:true,microEdition:s,record:{registration_id:'51',album_id:room.albumId,album_copy_number:ev.copyNumber}}});
 assert.equal(board.groups.albumRarity.editionNumber.value,2);assert.equal(board.groups.albumRarity.editionLimit.value,10);
});

test('verified paid Arena copy can read its posted edition into Gathering Board; no mint or delivery is authorized',async()=>{
 const f=fixture();await postArenaMicroRoom(f.db,{room,dryRun:false,env:{AJINE_CONFIRM_ARENA_MICRO_ROOM:'YES'}});
 const ev={verified:true,source:'commercial-postgres-readback',registrationVerified:true,ownershipVerified:true,paymentRecordMatched:true,albumId:room.albumId,registrationId:'51',copyNumber:'COPY-BETA-103',microEdition:edition,arena:{slotNumber:1}};
 const readPosted=(e)=>readPostedMicroEdition(e,{connect:async()=>f.db});
 const g=await prepareArenaEditionGathering(ev,{readPosted});
 assert.equal(g.edition.editionId,2);assert.equal(g.board.groups.albumRarity.editionLimit.value,10);assert.equal(g.mintAuthorized,false);assert.equal(g.deliveryAuthorized,false);
 await assert.rejects(prepareArenaEditionGathering({...ev,copyNumber:'COPY-BETA-101'},{readPosted}),/MICRO_COPY_LOG_CONFLICT/);
});


const sha=x=>createHash('sha256').update(x).digest('hex');
function stageFixture(quantity=500){
 const e={editionId:2,editionNumber:1,quantity:20000,firstCopy:1,lastCopy:20000,backsideColor:'#E5E7EB'};
 const payload={schema:'arena.purchase-order.v1',albumId:'ALBUM-BETA-share_123',manifestId:'pub_stage',dropAt:'2026-01-01T00:00:00.000Z',frozenAt:'2026-01-01T00:00:00.000Z',microEdition:e,
  roomCapacity:quantity,reservedCopyQuantity:quantity,reservedCopyRange:{first:1,last:quantity},paidQuantity:quantity,unpaidRoomQuantity:0,unfilledReservedQuantity:0,
  paidSlots:Array.from({length:quantity},(_,i)=>({slotNumber:i+1,orderId:'o'+Math.floor(i/3)})),inventoryDispatchAuthorized:false};
 const order={...payload,purchaseOrderId:'arena-po-'+sha(JSON.stringify(payload))};
 const originalCount=quantity-Math.floor(quantity*.02),secondChanceCount=quantity-originalCount,macroQuantity=quantity+secondChanceCount;
 const card=(id,requestId,{diluted=false}={})=>{
  const root='STREET-PHARAOHS-SLOT-12-'+String(id).padStart(9,'0'),serial=diluted?'SLAB-SLAB-01-R1-'+String(id).padStart(9,'0'):root;
  return {requestId,transactionId:'tx-'+id,rootSerial:root,serial,collectionCode:diluted?'SLAB':'STREET-PHARAOHS',releaseCode:diluted?'SLAB-01-R1':'SLOT-12',characterCode:diluted?'SLAB-01':'BARE',rarityTier:diluted?'Legendary':'Common',macroIntakeRarity:'Common',frontArtwork:'file-front',backArtwork:'file-back',pairSha256:sha('pair'),frontSha256:sha('front'),backSha256:sha('back')};
 };
 const originals=Array.from({length:originalCount},(_,i)=>card(i+1,'arena-macro-po:'+order.purchaseOrderId+':original:'+i,{diluted:i===0}));
 const secondChance=Array.from({length:secondChanceCount},(_,i)=>({secondChanceSerial:'SC-'+sha(String(i)).toUpperCase(),base:card(originalCount+1+i,'second-chance-room:'+order.purchaseOrderId+':base:'+i),bonus:card(originalCount+secondChanceCount+1+i,'second-chance-room:'+order.purchaseOrderId+':bonus:'+i,{diluted:i===0})}));
 const macro={schema:'arena.macro-po-receipt.v1',purchaseOrderId:order.purchaseOrderId,albumId:order.albumId,manifestId:order.manifestId,roomQuantity:quantity,originalCount,secondChanceCount,macroQuantity,originals,secondChance,journal:{lines:macroQuantity*2,debits:macroQuantity,credits:macroQuantity},directusJournalAndLedgerVerified:true,roomDispatched:false,microAllocated:false,distributionAuthorized:false,minted:false};
 const rules=[{album_id:order.albumId,campaign_id:null,enabled:true,rarity:'Rare',start_copy:1,end_copy:1},{album_id:order.albumId,campaign_id:null,enabled:true,rarity:'Common',start_copy:2,end_copy:quantity}];
 return {order,macro,priceCents:2500,microEvidence:{roomCopies:0,otherCopies:0},rules};
}
const live={apply:true,env:{AJINE_ARENA_ROOM_STAGE_ENABLED:'true'}};
function assignedRoom(stage){
 const o=stage.order;
 const assignments=o.paidSlots.map((p,i)=>({...p,copyNumber:o.roomCapacity-i,paid:true}));
 return {albumId:o.albumId,manifestId:o.manifestId,edition:o.microEdition,purchaseOrderId:o.purchaseOrderId,capacity:o.roomCapacity,ceiling:o.reservedCopyQuantity,assignments,paidRows:assignments.map(a=>({...a,registrationId:String(1000+a.slotNumber),verified:true,microEdition:o.microEdition}))};
}
test('500 reserved Micro copies join the existing 510 Macro serials into 490 two-card and 10 three-card products; no registration or new Macro draw',async()=>{
 const source=stageFixture(),f=fixture(source);
 const applied=await stageArenaRoomEntrance(f.db,{source,...live,random:n=>n-1});
 assert.equal(applied.roomReady,true);assert.equal(applied.microReserved,500);
 assert.deepEqual(applied.microJournal,{lines:1000,debits:500,credits:500});
 assert.deepEqual(applied.macroJournal,{lines:1020,debits:510,credits:510});
 const state=f.state(),receipt=state.roomReceipts[0].receipt;
 assert.deepEqual([state.inv.available_copies,state.inv.reserved_copies,state.inv.issued_copies],[19500,500,0]);
 assert.equal(receipt.products.length,500);
 assert.equal(receipt.products.filter(p=>p.secondChance!==null).length,10);
 assert.equal(receipt.products[0].micro.rarity,'Rare');
 assert.equal(receipt.products[0].primaryCard.collectionCode,'SLAB');
 assert.equal(receipt.products[490].secondChance.bonusCard.collectionCode,'SLAB');
 assert.equal(new Set(receipt.products.flatMap(p=>[p.primaryCard.serial,...(p.secondChance?[p.secondChance.bonusCard.serial]:[])])).size,510);
 assert.equal(receipt.distributionAuthorized,false);assert.equal(receipt.customerAssigned,false);
 const replay=await stageArenaRoomEntrance(f.db,{source,...live,random:()=>{throw Error('UNEXPECTED_REDRAW')}});
 assert.equal(replay.replayed,true);assert.equal(replay.inventoryChanged,false);
 assert.equal(f.state().journal.length,501);
});
test('room stage rehearses with rollback and receipt failure rolls back every Micro reservation',async()=>{
 const source=stageFixture(50),f=fixture(source);
 const dry=await stageArenaRoomEntrance(f.db,{source});
 assert.equal(dry.rolledBack,true);assert.equal(dry.roomReady,false);assert.equal(f.state().inv,null);
 f.failReceipt=true;
 await assert.rejects(stageArenaRoomEntrance(f.db,{source,...live}),/RECEIPT_TEST_FAILURE/);
 assert.equal(f.state().inv,null);assert.equal(f.state().copies.length,0);assert.equal(f.state().roomReceipts.length,0);
});
test('missing Macro receipt, duplicate serial or unconfigured rarity prevent room staging',async()=>{
 const source=stageFixture(50);
 await assert.rejects(stageArenaRoomEntrance(fixture({...source,macro:null}).db,{source,...live}),/MACRO_RECEIPT_REQUIRED/);
 const dup=structuredClone(source);dup.macro.secondChance[0].bonus.serial=dup.macro.originals[0].serial;
 assert.throws(()=>buildArenaRoomProducts(dup.order,dup.macro,dup.rules),/CARD_REUSE/);
 await assert.rejects(stageArenaRoomEntrance(fixture({...source,rules:[]}).db,{source,...live}),/RARITY_RULE_REQUIRED/);
 await assert.rejects(stageArenaRoomEntrance(fixture(source).db,{source:{...source,microEvidence:{roomCopies:1,otherCopies:0}},...live}),/NOT_AUTHORIZED/);
});
test('paid registration consumes staged Micro reservation only once, preserving original copy identities and available balance',async()=>{
 const source=stageFixture(50),f=fixture(source),r=assignedRoom(source);
 await stageArenaRoomEntrance(f.db,{source,...live});
 const e={verified:true,source:'commercial-postgres-readback',registrationVerified:true,ownershipVerified:true,paymentRecordMatched:true,albumId:r.albumId,registrationId:r.paidRows[0].registrationId,copyNumber:'COPY-BETA-50',microEdition:r.edition,arena:{slotNumber:1,purchaseOrderId:r.purchaseOrderId,manifestId:r.manifestId}};
 await assert.rejects(readPostedMicroEdition(e,{connect:async()=>f.db}),/COPY_LOG_CONFLICT/);
 const result=await postArenaMicroRoom(f.db,{room:r,dryRun:false,env:{AJINE_CONFIRM_ARENA_MICRO_ROOM:'YES'}});
 assert.equal(result.fromStagedReservation,true);assert.equal(result.issued,50);
 assert.deepEqual([f.state().inv.available_copies,f.state().inv.reserved_copies,f.state().inv.issued_copies],[19950,0,50]);
 assert.equal(f.state().copies.length,100);
 assert.equal(f.state().journal.length,101);
 const posted=await readPostedMicroEdition(e,{connect:async()=>f.db});
 assert.equal(posted.copyNumber,50);assert.equal(posted.arenaStagedRarity,'Common');
 const replay=await postArenaMicroRoom(f.db,{room:r,dryRun:false,env:{AJINE_CONFIRM_ARENA_MICRO_ROOM:'YES'}});
 assert.equal(replay.replayed,true);assert.equal(f.state().journal.length,101);
});
