import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {confirmSecondChanceMacroOrder} from '../server/macro/confirmSecondChanceMacroOrder.mjs';
import {selectAvailableCollection1Candidate} from '../server/macro/collection1AvailableSelector.mjs';
import {readSealedArenaPurchaseOrder,planSealedArenaPurchaseOrder} from '../server/readSealedArenaPurchaseOrder.mjs';
import {stageArenaMacroPurchaseOrder} from '../server/stageArenaMacroPurchaseOrder.mjs';
const secret='test-only-secret-'.repeat(3);
const enabledEnv={AJINE_SECOND_CHANCE_ENABLED:'true'};
const hash=b=>createHash('sha256').update(b).digest('hex');
const makeDb=({room,stockPerRelease=30}={})=>{
 const releases=Array.from({length:13},(_,i)=>{
  const code='TEST-'+String(i+1).padStart(2,'0'),prefix='STREET-PHARAOHS-'+code;
  return {release_code:code,character_code:'C'+i,rarity_tier:i>=11?'Common':'Rare',serial_prefix:prefix,first_serial:prefix+'-000000001',last_serial:prefix+'-'+String(stockPerRelease).padStart(9,'0')};
 });
 let journal=[],registry=[],receipts=[],report=[],snapshot,artReads=0,failArtAt=Infinity,failProjection=false;
 const db={get journal(){return journal},get registry(){return registry},get receipts(){return receipts},set failArtAt(n){failArtAt=n},set failProjection(v){failProjection=v},async query(q,p=[]){
 const rows=r=>({rows:r});
 if(q==='BEGIN'){snapshot=structuredClone({journal,registry,receipts,report});return rows([])}
 if(q==='COMMIT'){snapshot=null;return rows([])}
 if(q==='ROLLBACK'){({journal,registry,receipts,report}=snapshot);snapshot=null;return rows([])}
 if(q.includes('pg_advisory_xact_lock')||q.includes('set_config')||q==='SET CONSTRAINTS ALL IMMEDIATE')return rows([]);
 if(q==='SELECT current_database() AS name')return rows([{name:'ajine_nft_postgres'}]);
 if(q.includes('FROM public."Edition_Micro"')){
  const o=room.order,e=o.microEdition;
  return rows([{edition_id:e.editionId,edition_number:e.editionNumber,edition_quantity:e.quantity,edition_first:e.firstCopy,edition_last:e.lastCopy,backside_color:e.backsideColor,
    album_id:o.albumId,manifest_id:o.manifestId,current_pool_size:o.roomCapacity,campaign_ceiling:o.reservedCopyQuantity,first_copy_number:o.reservedCopyRange.first,last_copy_number:o.reservedCopyRange.last,
    prepaid_price_cents:room.priceCents,release_type:'arena',release_mode:'scheduled',status:'published',schedule_hold:false,release_at:o.dropAt,album_release_at:o.dropAt}]);
 }
 if(q.includes('SELECT purchase_order_id,receipt FROM ajine_private.arena_macro_po_receipts'))return rows(receipts.filter(r=>r.receipt.albumId===p[0]));
 if(q.includes('INSERT INTO ajine_private.arena_macro_po_receipts')){
  const [purchase_order_id,album_id,raw]=p,receipt=JSON.parse(raw);
  assert.equal(receipt.albumId,album_id);receipts.push({purchase_order_id,receipt});return rows([{receipt}]);
 }
 if(q.includes('SELECT coalesce(sum(net_units)'))return rows([{n:13*stockPerRelease-journal.length}]);
 const journalLines=()=>journal.flatMap(j=>['PRINTED_CARDS','INVENTORY_ASSET'].map(account_code=>({
  source_reference:j.source_reference,transaction_id:j.transaction_id,event_type:j.source_reference.includes('second-chance-room:')?(j.source_reference.includes(':base:')?'SECOND_CHANCE_BASE_CONFIRMED':'SECOND_CHANCE_BONUS_CONFIRMED'):'PRINT_CONFIRMED',
  account_code,collection_code:'STREET-PHARAOHS',release_ref:j.release_code,character_code:j.character_code,rarity_tier:j.rarity_tier,debit_units:account_code==='PRINTED_CARDS'?1:0,credit_units:account_code==='INVENTORY_ASSET'?1:0
 })));
 if(q.includes('SELECT source_reference,transaction_id,event_type,account_code')){
  const data=q.includes('public."Macro_Journal"')?report:journalLines();
  return rows(data.filter(r=>p.some(prefix=>r.source_reference.startsWith(prefix))));
 }
 if(q.includes('SELECT collection,note FROM public.directus_collections'))return rows(['Macro_Journal','Macro_Ledger'].map(collection=>({collection,note:'AJINE Macro report snapshot: test'})));
 if(q==='DELETE FROM public."Macro_Journal"'){report=[];return rows([]);}
 if(q.includes('INSERT INTO public."Macro_Journal"')){report=failProjection?[]:journalLines();return rows([]);}
 if(q==='DELETE FROM public."Macro_Ledger"'||q.includes('INSERT INTO public."Macro_Ledger"'))return rows([]);
 if(q.includes('SELECT (SELECT count(*) FROM public."Macro_Ledger")'))return rows([{ok:true}]);
 if(q.includes('FROM public."AJINE_Second_Chance_Registry"'))return rows(registry.filter(r=>r.macro_request_id===p[0]));
 if(q.includes('macro_official_journal')){
  const j=journal.filter(r=>r.source_reference.startsWith(p[0]));
  return rows(['base','bonus'].map(kind=>{const n=j.filter(r=>r.source_reference.includes(':'+kind+':')).length;return {event_type:'SECOND_CHANCE_'+kind.toUpperCase()+'_CONFIRMED',lines:n*2,debits:n,credits:n};}));
 }
 if(q.includes('left(source_reference'))return rows(journal.filter(r=>r.source_reference.startsWith(p[0])));
 if(q.includes('JOIN ajine_private.collection1_inventory_balances'))return rows(releases.map(r=>({...r,on_hand_units:stockPerRelease-journal.filter(j=>j.release_code===r.release_code).length})));
 if(q.includes('ORDER BY card_serial_id'))return rows(journal.filter(j=>j.release_code===p[0]).sort((a,b)=>a.card_serial_id.localeCompare(b.card_serial_id)));
 if(q.includes('Dilution_Serial_Log'))return rows([]);
 if(q.includes('collection1_artwork_serial_ranges')){
  if(++artReads===failArtAt)throw Error('ARTWORK_TEST_FAILURE');
  const r=releases.find(r=>r.release_code===p[0]),b=Buffer.from(r.character_code);
  return rows([{pair_sha256:hash(b),front_bytes:b,back_bytes:b,pair_data:{frontSha256:hash(b),backSha256:hash(b),characterCode:r.character_code,collectionCode:'STREET-PHARAOHS',frontArtwork:'front',backArtwork:'back'}}]);
 }
 if(q.includes('WHERE event_key=$1'))return rows(journal.filter(j=>'macro-print:'+j.source_reference===p[0]));
 if(q.includes('SELECT serial_prefix,first_serial,last_serial'))return rows(releases.filter(r=>r.release_code===p[0]&&r.character_code===p[1]&&r.rarity_tier===p[2]));
 if(q.includes('SELECT on_hand_units'))return rows([{on_hand_units:stockPerRelease-journal.filter(j=>j.release_code===p[0]).length}]);
 if(q.includes('INSERT INTO ajine_private.collection1_inventory_journal')){
  assert.match(q,/'PRINTED_CARDS',1,0/);assert.match(q,/'INVENTORY_ASSET',0,1/);
  const [transaction_id,event,release_code,character_code,rarity_tier,prefix,source_reference,card_serial_id]=p;
  assert.equal(event,'macro-print:'+source_reference);
  assert.ok(!journal.some(j=>j.card_serial_id===card_serial_id||j.source_reference===source_reference));
  journal.push({transaction_id,release_code,character_code,rarity_tier,source_reference,card_serial_id});return rows([]);
 }
 if(q.includes('INSERT INTO public."AJINE_Second_Chance_Registry"')){
  const [second_chance_id,macro_request_id,original_mystery_card_id,reward_mystery_card_id,macro_allocation_ref,reward_rarity]=p;
  if(macro_request_id.includes(':ROLLBACK-'))assert.ok(Number.isInteger(p[6])&&p[6]<0);else assert.equal(p.length,6);
  registry.push({second_chance_id,macro_request_id,original_mystery_card_id,reward_mystery_card_id,macro_allocation_ref,reward_rarity,status:'assigned',assigned_at:'now'});return rows([]);
 }
 throw Error('Unexpected query '+q);
 }};return db;
};
test('Common only mode preserves normal selector default and eligible uniform bounds',async()=>{
 const db=makeDb();
 const normal=await selectAvailableCollection1Candidate({db,random:n=>{assert.equal(n,390);return 0}});
 const common=await selectAvailableCollection1Candidate({db,selection:'common',random:n=>{assert.equal(n,60);return 0}});
 assert.equal(normal.rarityTier,'Rare');assert.equal(common.rarityTier,'Common');
});
test('10 paired products post 20 distinct prints, 10 Common bases and 10 normal bonuses, then replay without stock change',async()=>{
 const db=makeDb(),request={roomId:'ROOM-1',count:10,secret,env:enabledEnv};
 const a=await confirmSecondChanceMacroOrder(db,request);
 assert.equal(a.confirmedInventoryUnits,20);assert.equal(db.journal.length,20);
 assert.equal(db.registry.length,10);assert.equal(a.roomDispatched,false);assert.equal(a.minted,false);
 assert.ok(db.journal.slice(0,10).every(j=>j.rarity_tier==='Common'));
 assert.ok(db.journal.slice(10).every(j=>j.source_reference.includes(':bonus:')));
 assert.equal(new Set(db.journal.map(j=>j.card_serial_id)).size,20);
 const b=await confirmSecondChanceMacroOrder(db,request);
 assert.deepEqual(a.products,b.products);assert.equal(b.inventoryChanged,false);assert.equal(db.journal.length,20);
 await assert.rejects(confirmSecondChanceMacroOrder(db,{...request,count:9}),/RECONCILIATION_REQUIRED/);
 assert.equal(db.registry.length,10);
});
test('bonus failure rolls back every base print and pair record',async()=>{
 const db=makeDb();db.failArtAt=11;
 await assert.rejects(confirmSecondChanceMacroOrder(db,{roomId:'ROOM-2',count:10,secret,env:enabledEnv}),/ARTWORK_TEST_FAILURE/);
 assert.equal(db.journal.length,0);assert.equal(db.registry.length,0);
});
test('wrong registry pair cannot be replayed or redrawn',async()=>{
 const db=makeDb(),request={roomId:'ROOM-3',count:1,secret,env:enabledEnv};
 await confirmSecondChanceMacroOrder(db,request);
 db.registry[0].reward_mystery_card_id='wrong';
 await assert.rejects(confirmSecondChanceMacroOrder(db,request),/READBACK_FAILED/);
 assert.equal(db.journal.length,2);
});

test('guarded rollback exercises both official posting sides without committing registry or journal rows',async()=>{
 const db=makeDb(),request={roomId:'ROLLBACK-TEST',count:10,secret,dryRun:true};
 const r=await confirmSecondChanceMacroOrder(db,request);
 assert.equal(r.rolledBack,true);assert.equal(r.confirmedInventoryUnits,0);assert.equal(r.wouldConfirmInventoryUnits,20);
 assert.equal(r.accounting.reduce((n,x)=>n+x.lines,0),40);
 assert.equal(r.inventoryChanged,false);assert.equal(db.journal.length,0);assert.equal(db.registry.length,0);
 await assert.rejects(confirmSecondChanceMacroOrder(db,{...request,dryRun:false}),/MODE_MISMATCH/);
 await assert.rejects(confirmSecondChanceMacroOrder(db,{...request,roomId:'REAL-ROOM'}),/MODE_MISMATCH/);
});


function sealedRoom(capacity=500,paid=capacity,ceiling=capacity){
 const payload={schema:'arena.purchase-order.v1',albumId:'ALBUM-BETA-share_123',manifestId:'manifest-test',dropAt:'2026-01-01T00:00:00.000Z',frozenAt:'2026-01-01T00:00:00.000Z',
  microEdition:{editionId:1,editionNumber:1,quantity:20000,firstCopy:1,lastCopy:20000,backsideColor:'#E5E7EB'},
  roomCapacity:capacity,reservedCopyQuantity:ceiling,reservedCopyRange:{first:1,last:ceiling},paidQuantity:paid,unpaidRoomQuantity:capacity-paid,unfilledReservedQuantity:ceiling-paid,
  paidSlots:Array.from({length:paid},(_,i)=>({slotNumber:i+1,orderId:'order-'+Math.floor(i/3)})),inventoryDispatchAuthorized:false};
 return {order:{...payload,purchaseOrderId:'arena-po-'+hash(JSON.stringify(payload))},priceCents:2500};
}
const stageOptions={secret,apply:true,env:{AJINE_ARENA_MACRO_PO_ENABLED:'true',...enabledEnv}};
test('only fixed sold-out sealed PO is eligible; expansion and partial sales stay held',()=>{
 assert.deepEqual(planSealedArenaPurchaseOrder(sealedRoom().order),{roomQuantity:500,originalCount:490,secondChanceCount:10,macroQuantity:510});
 assert.deepEqual(planSealedArenaPurchaseOrder(sealedRoom(50).order),{roomQuantity:50,originalCount:49,secondChanceCount:1,macroQuantity:51});
 assert.throws(()=>planSealedArenaPurchaseOrder(sealedRoom(500,350).order),/FIXED_SOLD_OUT/);
 assert.throws(()=>planSealedArenaPurchaseOrder(sealedRoom(500,500,5000).order),/FIXED_SOLD_OUT/);
 assert.throws(()=>planSealedArenaPurchaseOrder({...sealedRoom().order,paidQuantity:499}),/EDITION_PO_MISMATCH/);
 assert.throws(()=>planSealedArenaPurchaseOrder(sealedRoom().order,{now:0}),/NOT_DUE/);
});
test('authoritative PO reader uses read-only transaction and confirms paid slots',async()=>{
 const room=sealedRoom(50),o=room.order;
 let bad=false,prior=false;const commands=[];
 const db={async query(q,p=[]){commands.push(q);
  const rows=r=>({rows:r});
  if(q.startsWith('BEGIN')||q==='COMMIT'||q==='ROLLBACK')return rows([]);
  if(q==='SELECT current_database() AS name')return rows([{name:'directus_h9v5'}]);
  if(q.includes('FROM public.ajine_album_arena_ledger'))return rows([{album_id:o.albumId,manifest_id:o.manifestId,capacity:50,ceiling:50,price_cents:2500,reservations_frozen_at:o.frozenAt,micro_edition_snapshot:o.microEdition,arena_purchase_order:o}]);
  if(q.includes("FILTER(WHERE status='reserved')"))return rows([{pending:0,paid:17}]);
  if(q.includes('SELECT s.slot_number,o.order_id'))return rows(o.paidSlots.map((s,i)=>({slot_number:s.slotNumber,order_id:bad&&i===0?'different':s.orderId})));
  if(q.includes('SELECT count(*)::int AS n'))return rows([{n:50}]);
  if(q.includes('drop_allocations'))return rows(prior?[{}]:[]);
  throw Error(q);
 }};
 assert.deepEqual(await readSealedArenaPurchaseOrder(db,'share_123'),room);
 assert.equal(commands[0],'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 bad=true;await assert.rejects(readSealedArenaPurchaseOrder(db,'share_123'),/PAID_READBACK/);
 bad=false;prior=true;await assert.rejects(readSealedArenaPurchaseOrder(db,'share_123'),/ALREADY_ALLOCATED/);
});
test('500 sold-out positions stage 490 original and 10 paired products, 510 balanced prints in one commit; replay never draws again',async()=>{
 const source=sealedRoom(),db=makeDb({room:source,stockPerRelease:100});
 const result=await stageArenaMacroPurchaseOrder(db,{source,...stageOptions});
 assert.equal(result.receiptCommitted,true);assert.equal(result.distributionAuthorized,false);assert.equal(result.microAllocated,false);
 assert.deepEqual(result.journal,{lines:1020,debits:510,credits:510});
 assert.equal(db.journal.length,510);assert.equal(db.registry.length,10);assert.equal(db.receipts.length,1);
 const r=db.receipts[0].receipt;
 assert.equal(r.originals.length,490);assert.equal(r.secondChance.length,10);assert.equal(r.roomDispatched,false);
 assert.equal(new Set([...r.originals,...r.secondChance.flatMap(p=>[p.base,p.bonus])].map(c=>c.serial)).size,510);
 const replay=await stageArenaMacroPurchaseOrder(db,{source,...stageOptions});
 assert.equal(replay.replayed,true);assert.equal(replay.inventoryChanged,false);assert.equal(db.journal.length,510);
 assert.equal(db.receipts.length,1);
});
test('rollback-only rehearsal leaves original cards, paired products, reports and receipt unchanged',async()=>{
 const source=sealedRoom(50),db=makeDb({room:source,stockPerRelease:100});
 const result=await stageArenaMacroPurchaseOrder(db,{source,secret});
 assert.equal(result.rolledBack,true);assert.equal(result.receiptCommitted,false);
 assert.equal(result.journal.debits,51);assert.equal(result.journal.credits,51);
 assert.equal(db.journal.length,0);assert.equal(db.registry.length,0);assert.equal(db.receipts.length,0);
});
test('failure in SC bonus or Directus journal rolls back all original Macro prints too',async()=>{
 const source=sealedRoom(50),db=makeDb({room:source,stockPerRelease:100});
 db.failArtAt=51;
 await assert.rejects(stageArenaMacroPurchaseOrder(db,{source,...stageOptions}),/ARTWORK_TEST_FAILURE/);
 assert.equal(db.journal.length,0);assert.equal(db.registry.length,0);assert.equal(db.receipts.length,0);
 db.failArtAt=Infinity;db.failProjection=true;
 await assert.rejects(stageArenaMacroPurchaseOrder(db,{source,...stageOptions}),/JOURNAL_COUNT_MISMATCH/);
 assert.equal(db.journal.length,0);assert.equal(db.registry.length,0);assert.equal(db.receipts.length,0);
});
test('disabled worker cannot commit and conflicting previous receipt holds before printing',async()=>{
 const source=sealedRoom(50),db=makeDb({room:source,stockPerRelease:100});
 await assert.rejects(stageArenaMacroPurchaseOrder(db,{source,secret,apply:true,env:{}}),/EXECUTION_DISABLED/);
 await stageArenaMacroPurchaseOrder(db,{source,...stageOptions});
 db.receipts[0].receipt.originals[0].serial='changed';
 await assert.rejects(stageArenaMacroPurchaseOrder(db,{source,...stageOptions}),/REPLAY_CONFLICT/);
 assert.equal(db.journal.length,51);assert.equal(db.registry.length,1);
});


test('committed Macro PO feeds the existing 500 paid slots once, including intact 10 Second Chance packages',async()=>{
 const source=sealedRoom(),o=source.order,db=makeDb({room:source,stockPerRelease:100});
 await stageArenaMacroPurchaseOrder(db,{source,...stageOptions});
 const receipt=db.receipts[0].receipt;
 const {verifyArenaMacroReceipt,arenaMacroProductForRegistration,readArenaMacroRoomReady,postReconciledArenaMicroRoom}=await import('../server/arenaMacroPoHandoff.mjs');
 const {prepareArenaEditionGathering}=await import('../server/arenaEditionAssembly.mjs');
 const id={albumId:o.albumId,purchaseOrderId:o.purchaseOrderId,manifestId:o.manifestId};
 const summary=verifyArenaMacroReceipt(receipt,id);
 assert.deepEqual([summary.roomQuantity,summary.originalCount,summary.secondChanceCount,summary.macroQuantity],[500,490,10,510]);
 assert.equal(summary.originals,undefined);assert.equal(summary.secondChance,undefined);
 const assignment=slot=>({verified:true,source:'commercial-postgres-readback',registrationVerified:true,paymentRecordMatched:true,ownershipVerified:true,registrationId:String(slot),albumId:o.albumId,copyNumber:'COPY-BETA-'+(501-slot),microEdition:o.microEdition,arena:{slotNumber:slot,manifestId:o.manifestId,purchaseOrderId:o.purchaseOrderId,roomCapacity:500,roomCeiling:500}});
 const products=Array.from({length:500},(_,i)=>arenaMacroProductForRegistration(assignment(i+1),receipt));
 assert.equal(products.filter(p=>p.secondChance).length,10);
 const serials=products.flatMap(p=>[p.assignmentRef,...(p.secondChance?[p.secondChance.bonus.serial]:[])]);
 assert.equal(new Set(serials).size,510);
 assert.deepEqual(products.map(p=>p.copyNumber),Array.from({length:500},(_,i)=>'COPY-BETA-'+(500-i)));
 assert.deepEqual(products[0],arenaMacroProductForRegistration(assignment(1),receipt));
 const winning=products.findIndex(p=>p.secondChance)+1,e=assignment(winning);
 const g=await prepareArenaEditionGathering(e,{readPosted:async()=>({...o.microEdition,copyNumber:501-winning}),readMacro:async()=>arenaMacroProductForRegistration(e,receipt)});
 assert.equal(g.board.groups.macroMystery.assignmentRef.value,products[winning-1].assignmentRef);
 assert.deepEqual(g.macroProduct.secondChance,products[winning-1].secondChance);
 assert.equal(g.mintAuthorized,false);assert.equal(g.deliveryAuthorized,false);
 assert.throws(()=>arenaMacroProductForRegistration({...e,ownershipVerified:false},receipt),/REGISTRATION_REQUIRED/);
 assert.throws(()=>verifyArenaMacroReceipt({...receipt,journal:{lines:1020,debits:510,credits:509}},id),/RECEIPT_INVALID/);
 assert.throws(()=>verifyArenaMacroReceipt({...receipt,originals:[receipt.originals[0],...receipt.originals.slice(0,-1)]},id),/RECEIPT_INVALID/);
 // Existing authenticated transport is a read-only count projection.
 const commands=[];
 const open=async()=>({async query(q){commands.push(q);return {rows:q.includes('current_database')?[{name:'ajine_nft_postgres'}]:q.includes('SELECT receipt')?[{receipt}]:[]};},async end(){}});
 assert.deepEqual(await readArenaMacroRoomReady(id,{open}),summary);
 assert.ok(commands.every(q=>q.startsWith('SELECT')||q==='BEGIN READ ONLY'));
 // Reuse the existing Micro journal call, never a second reserve or print.
 const registeredRoom={albumId:o.albumId,purchaseOrderId:o.purchaseOrderId,manifestId:o.manifestId,capacity:500,ceiling:500,paidRows:products.map(p=>({registrationId:p.registrationId}))};
 const calls=[];
 const opts={env:{AJINE_CONFIRM_ARENA_MICRO_ROOM:'YES'},readRoom:async()=>registeredRoom,readMacro:async()=>summary,post:async(_,args)=>{calls.push(args);return {balanced:true,issued:500,rolledBack:false};}};
 await postReconciledArenaMicroRoom({}, {},o.albumId,opts);
 assert.equal(calls.length,1);assert.equal(calls[0].room,registeredRoom);assert.equal(calls[0].dryRun,false);
 await assert.rejects(postReconciledArenaMicroRoom({}, {},o.albumId,{...opts,readMacro:async()=>({...summary,macroReady:false})}),/MACRO_PO_REQUIRED/);
 assert.equal(calls.length,1);assert.equal(db.journal.length,510);assert.equal(db.receipts.length,1);
});

test('two scoped 25-seat paid orders authorize exactly 49 originals plus one pair',async()=>{
 const {createHash}=await import('node:crypto');
 const room=sealedRoom(50),o=room.order,users=['user_test1','user_test2'];
 const {purchaseOrderId,...base}=o;
 const payload={...base,paidSlots:base.paidSlots.map((s,i)=>({...s,orderId:'order-'+Math.floor(i/25)}))};
 const order={...payload,purchaseOrderId:'arena-po-'+createHash('sha256').update(JSON.stringify(payload)).digest('hex')};
 let scope=users;const paid=order.paidSlots.map((x,i)=>({slot_number:x.slotNumber,order_id:x.orderId,customer_id:users[Math.floor(i/25)]}));
 const db={async query(q){
  const rows=r=>({rows:r});
  if(q.startsWith('BEGIN')||q==='COMMIT'||q==='ROLLBACK')return rows([]);
  if(q.includes('current_database'))return rows([{name:'directus_h9v5'}]);
  if(q.includes('FROM public.ajine_album_arena_ledger'))return rows([{album_id:o.albumId,manifest_id:o.manifestId,capacity:50,ceiling:50,price_cents:2500,reservations_frozen_at:o.frozenAt,micro_edition_snapshot:o.microEdition,arena_purchase_order:order,sandbox_test_buyer_ids:scope}]);
  if(q.includes('FILTER(WHERE'))return rows([{pending:0,paid:2}]);
  if(q.includes('SELECT s.slot_number,o.order_id'))return rows(paid);
  if(q.includes('SELECT count(*)::int AS n'))return rows([{n:50}]);
  if(q.includes('drop_allocations'))return rows([]);
  throw Error(q);
 }};
 const source=await readSealedArenaPurchaseOrder(db,'share_123');
 assert.deepEqual(planSealedArenaPurchaseOrder(source.order),{roomQuantity:50,originalCount:49,secondChanceCount:1,macroQuantity:51});
 const staged=await stageArenaMacroPurchaseOrder(makeDb({room:source,stockPerRelease:100}),{source,secret});
 assert.equal(staged.rolledBack,true);assert.equal(staged.journal.debits,51);assert.equal(staged.journal.credits,51);
 scope=null;await assert.rejects(readSealedArenaPurchaseOrder(db,'share_123'),/PAID_READBACK_MISMATCH/);
});


test('Second Chance defaults off: new live orders cannot consume inventory or create receipts',async()=>{
 const db=makeDb(),request={roomId:'ROOM-OFF',count:1,secret,env:{}};
 await assert.rejects(confirmSecondChanceMacroOrder(db,request),/SECOND_CHANCE_DISABLED/);
 assert.equal(db.journal.length,0);assert.equal(db.registry.length,0);
 const source=sealedRoom(50),staged=makeDb({room:source,stockPerRelease:100});
 await assert.rejects(stageArenaMacroPurchaseOrder(staged,{source,secret,apply:true,env:{AJINE_ARENA_MACRO_PO_ENABLED:'true'}}),/SECOND_CHANCE_DISABLED/);
 assert.equal(staged.journal.length,0);assert.equal(staged.registry.length,0);assert.equal(staged.receipts.length,0);
});
test('existing committed Second Chance orders and Arena receipts can replay with the flag off',async()=>{
 const db=makeDb(),request={roomId:'ROOM-OLD',count:1,secret,env:enabledEnv};
 const first=await confirmSecondChanceMacroOrder(db,request);
 const replay=await confirmSecondChanceMacroOrder(db,{...request,env:{}});
 assert.deepEqual(replay.products,first.products);assert.equal(replay.inventoryChanged,false);assert.equal(db.journal.length,2);
 const source=sealedRoom(50),staged=makeDb({room:source,stockPerRelease:100});
 await stageArenaMacroPurchaseOrder(staged,{source,...stageOptions});
 const prior=await stageArenaMacroPurchaseOrder(staged,{source,secret,apply:true,env:{AJINE_ARENA_MACRO_PO_ENABLED:'true'}});
 assert.equal(prior.replayed,true);assert.equal(prior.inventoryChanged,false);assert.equal(staged.journal.length,51);
});
