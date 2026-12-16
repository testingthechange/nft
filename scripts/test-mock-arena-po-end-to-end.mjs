/*
 * Mock-only cross-repository integration test. Run from NFT:
 *   node scripts/test-mock-arena-po-end-to-end.mjs ~/webshell222
 * All inventory and database/payment state is in memory. No credentials,
 * HTTP calls, DB connections, Polygon, notification or production workers.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {executeMockArenaPurchaseOrder} from '../server/mockArenaPurchaseOrder.mjs';
import {createMockMacroFulfillment} from '../server/macro/mockMacroFulfillment.mjs';
import {chooseUnusedCommonRoots} from '../server/readSubmittedSerialDilutionPlan.mjs';
import {buildSerialDilutionPlan} from '../server/serialDilutionPlan.mjs';
if(process.argv.length!==3)throw Error('USAGE: node scripts/test-mock-arena-po-end-to-end.mjs /path/to/webshell222');
const commercial=resolve(process.argv[2]);
const load=path=>import(pathToFileURL(resolve(commercial,'server',path)).href);
const [{prepareScheduledArenaPurchaseOrder},{sealArenaPurchaseOrder},{freezeScheduledAlbumArena}]=await Promise.all([
 load('arenaPurchaseOrderCycle.mjs'),load('albumArenaPurchaseOrder.mjs'),load('albumArenaScheduledLock.mjs')
]);
const share='share_987654321',albumId='ALBUM-BETA-'+share,manifestId='MOCK-ONLY-MANIFEST';
const edition={editionId:987654321,editionNumber:1,quantity:20000,firstCopy:1,lastCopy:20000,backsideColor:'#E5E7EB'};
const secret='MOCK-ONLY-NOT-A-CREDENTIAL-'.repeat(3);
const mockPaid=Array.from({length:350},(_,i)=>({slot_number:i+1,order_id:'mock-order-'+(i+1),customer_id:'mock-customer-'+(i+1),stripe_payment_intent:'pi_mock_'+(i+1)}));

// Simulated SQL adapter. The real scheduled cycle, freeze and PO builder/writer
// execute against it; unexpected statements (including allocation writes) fail.
function createDropFixture({fixtureShare=share,fixtureManifestId=manifestId,fixtureEdition=edition}={}){
 const share=fixtureShare,albumId='ALBUM-BETA-'+share,manifestId=fixtureManifestId,edition=fixtureEdition;
 const poTerms={currency:'usd',priceCents:2500,capacity:500,ceiling:500,firstCopyNumber:edition.firstCopy,lastCopyNumber:edition.firstCopy+499,microEdition:edition};
 let due=false,ambiguous=false,paid=[],pending=10,prior,poWrites=0;
 const calls=[];
 let ledger={album_id:albumId,manifest_id:manifestId,capacity:500,ceiling:500,price_cents:2500,micro_edition_snapshot:edition,reservations_frozen_at:null,arena_purchase_order:null};
 let terms=poTerms;
 const db={async query(sql,args=[]){
  calls.push(sql);
  if(sql==='BEGIN'){prior=structuredClone(ledger);return {rows:[]};}
  if(sql==='COMMIT'){prior=null;return {rows:[]};}
  if(sql==='ROLLBACK'){if(prior)ledger=prior;prior=null;return {rows:[]};}
  if(sql.startsWith('UPDATE')&&sql.includes('SET reservations_frozen_at=')){
   assert.deepEqual(args,[albumId,manifestId]);
   ledger.reservations_frozen_at??='2025-01-01T00:00:01.000Z';
   return {rows:[{reservations_frozen_at:ledger.reservations_frozen_at}],rowCount:1};
  }
  if(sql.includes('FOR UPDATE')&&sql.includes('ajine_album_arena_ledger'))return {rows:[ledger]};
  if(sql.includes('drop_allocations'))return {rows:[],rowCount:0};
  if(sql.includes('FILTER(WHERE'))return {rows:[{pending,paid:paid.length}]};
  if(sql.includes('JOIN public.ajine_album_arena_orders'))return {rows:paid};
  if(sql.includes('count(*)::int AS n'))return {rows:[{n:paid.length}]};
  if(sql.startsWith('UPDATE')&&sql.includes('SET arena_purchase_order=')){
   assert.equal(ledger.arena_purchase_order,null);assert.equal(args[0],albumId);
   ledger.arena_purchase_order=JSON.parse(args[1]);poWrites++;
   return {rows:[{arena_purchase_order:structuredClone(ledger.arena_purchase_order)}],rowCount:1};
  }
  throw Error('UNEXPECTED_MOCK_DB_STATEMENT');
 }};
 const readSchedule=async()=>({albumId,manifestId,dropDue:due,presaleOpen:!due,dates:{arenaDropAt:'2025-01-01T00:00:00.000Z'},purchaseTerms:terms});
 const reconcile=async(_,locked)=>{
  assert.equal(locked.albumId,albumId);assert.ok(ledger.reservations_frozen_at);
  if(ambiguous)return {ready:false,held:1,confirmed:0,released:0};
  paid=mockPaid.map(p=>({...p,order_id:share+'-'+p.order_id}));const released=pending;pending=0;
  return {ready:true,held:0,confirmed:paid.length,released};
 };
 return {calls,db,go:()=>prepareScheduledArenaPurchaseOrder(db,share,{readSchedule,freeze:freezeScheduledAlbumArena,reconcile,sealOrder:sealArenaPurchaseOrder}),
  due:()=>{due=true;},hold:()=>{ambiguous=true;},changeEdition:()=>{terms={...terms,microEdition:{...edition,editionId:123}};},
  po:()=>structuredClone(ledger.arena_purchase_order),writes:()=>poWrites};
}

// Mock Micro pre-assignment room supply. The real per-copy Micro posting is
// deliberately downstream of confirmed assignments, not invoked at entrance.
function stageMicro(po,expectedEdition=edition){
 const edition=expectedEdition;
 assert.deepEqual(po.microEdition,edition);
 const {first,last}=po.reservedCopyRange,quantity=last-first+1;
 assert.equal(quantity,po.roomCapacity);assert.equal(quantity,po.reservedCopyQuantity);
 assert.ok(first>=edition.firstCopy&&last<=edition.lastCopy);
 const copies=Array.from({length:quantity},(_,i)=>first+i);
 assert.equal(new Set(copies).size,quantity);
 const opening=edition.quantity;
 const journal=[{account:'available',debit:opening,credit:0},{account:'edition_supply',debit:0,credit:opening},
  {account:'reserved',debit:quantity,credit:0},{account:'available',debit:0,credit:quantity}];
 const debits=journal.reduce((n,r)=>n+r.debit,0),credits=journal.reduce((n,r)=>n+r.credit,0);
 assert.equal(debits,credits);
 const available=opening-quantity;assert.equal(available+quantity,opening);
 return {copies,summary:{editionNumber:edition.editionNumber,editionQuantity:opening,roomCopies:quantity,paidSeats:po.paidQuantity,unpaidSeats:po.unpaidRoomQuantity,availableBefore:opening,availableAfter:available,reservedAtEntrance:quantity,issued:0,debits,credits,balanced:true}};
}

const ranges=['A','B'].map(release_code=>({release_code,character_code:release_code,rarity_tier:'Common',serial_prefix:'STREET-PHARAOHS-'+release_code,first_serial:'STREET-PHARAOHS-'+release_code+'-000000001',last_serial:'STREET-PHARAOHS-'+release_code+'-000000300'}));
const rootStock=[...ranges.flatMap(r=>Array.from({length:300},(_,i)=>({serial:r.serial_prefix+'-'+String(i+1).padStart(9,'0'),rarity:'Common'}))),
 ...Array.from({length:400},(_,i)=>({serial:'MOCK-OTHER-'+i,rarity:'Rare'}))];
const blueprint=[{releaseCode:'R1',characterCode:'C1',rarityTier:'Rare',quantity:10,frontArtwork:'mock-front-1'},{releaseCode:'R2',characterCode:'C2',rarityTier:'Common',quantity:90,frontArtwork:'mock-front-2'}];
const ref=serial=>'MOCK-'+createHmac('sha256',secret).update(serial).digest('hex');
function applyDilution(stock,plan){
 const before=new Map(stock.map(card=>[card.serial,card]));
 assert.equal(before.size,stock.length);
 const replacement=[];
 for(const p of plan.pairs){
  const base=before.get(p.sourceSerial);
  assert.equal(base?.rarity,'Common','Dilution source missing, reused or not Common');
  assert.ok(!before.has(p.destinationSerial));
  before.delete(p.sourceSerial);
  // Macro intake stays Common; collection rarity/second serial travels with the product.
  replacement.push({serial:p.destinationSerial,rarity:p.macroIntakeRarity,collectionRarity:p.destinationRarity,sourceSerial:p.sourceSerial});
 }
 // Put converted serials first in this deterministic fixture to exercise their path.
 const inventory=[...replacement,...before.values()];
 assert.equal(new Set(inventory.map(c=>c.serial)).size,stock.length);
 assert.equal(inventory.length,stock.length);assert.equal(plan.macroSupplyDelta,0);
 const journal=plan.pairs.flatMap(p=>[{collection:p.sourceCollectionCode,debit:0,credit:1},{collection:p.destinationCollectionCode,debit:1,credit:0}]);
 const debits=journal.reduce((n,r)=>n+r.debit,0),credits=journal.reduce((n,r)=>n+r.credit,0);
 assert.equal(debits,credits);assert.equal(debits,100);
 return {inventory,replacement,summary:{before:stock.length,commonRootsRemoved:plan.sourceUnits,replacementSerialsLoaded:plan.returnedUnits,after:inventory.length,debits,credits,balanced:true}};
}
function stageDilution(stock=rootStock){
 const roots=chooseUnusedCommonRoots(ranges,[],100,()=>0);
 const plan=buildSerialDilutionPlan({requestId:1,collectionCode:'MOCK-COLLECTION',quantity:100,blueprint,sourceCards:roots});
 assert.equal(new Set(plan.pairs.map(p=>p.sourceSerial)).size,100);
 assert.equal(new Set(plan.pairs.map(p=>p.destinationSerial)).size,100);
 const output=applyDilution(stock,plan);
 assert.throws(()=>applyDilution(output.inventory,plan),/Dilution source missing/);
 return {...output,plan};
}
function gateEntrance(po,micro,dilution,result,stock){
 const allRefs=result.roomProducts.flatMap(p=>p.kind==='original'?[p.macroCardRef]:[p.baseCardRef,p.bonusCardRef]);
 const second=result.roomProducts.filter(p=>p.kind==='second_chance');
 const original=result.roomProducts.filter(p=>p.kind==='original');
 const sourceRefs=new Set(dilution.plan.pairs.map(p=>ref(p.sourceSerial)));
 const convertedRefs=new Set(dilution.replacement.map(c=>ref(c.serial)));
 assert.equal(original.length,490);assert.equal(second.length,10);
 assert.equal(new Set(second.map(p=>p.secondChanceSerial)).size,10);
 assert.equal(new Set(allRefs).size,510);assert.ok(allRefs.every(r=>!sourceRefs.has(r)));
 const dilutedDrawn=allRefs.filter(r=>convertedRefs.has(r)).length;
 assert.equal(dilutedDrawn,100); // deterministic test coverage, not odds
 const positions=result.roomProducts.map(p=>p.position);
 assert.deepEqual(positions,Array.from({length:500},(_,i)=>i+1));
 assert.equal(micro.copies.length,result.roomProducts.length);
 assert.equal(result.roomProducts.length,po.reservedCopyQuantity);
 assert.equal(result.inventoryAccounting.totalInventoryUnits,510);
 assert.equal(stock.reserved,510);assert.equal(stock.remaining+stock.reserved,dilution.summary.after);
 assert.equal(stock.requests,3);assert.ok(result.roomReentryGreen&&micro.summary.balanced&&dilution.summary.balanced);
 assert.equal(po.inventoryDispatchAuthorized,false);assert.equal(result.issued,false);assert.equal(result.liveInventoryChanged,false);
 return {mode:'MOCK_ONLY',purchaseOrderCreated:true,edition:micro.summary,dilution:dilution.summary,
  macro:{original:original.length,secondChanceBaseCommon:second.length,secondChanceBonusMystery:second.length,
   totalCards:allRefs.length,productPositions:result.roomProducts.length,dilutedCardsDrawn:dilutedDrawn,
   stockBefore:dilution.summary.after,stockRemaining:stock.remaining,roomStaging:stock.reserved,debits:510,credits:510,balanced:true},
  roomEntrance:{microCopies:micro.copies.length,mysteryProducts:result.roomProducts.length,pairedSecondChanceProducts:second.length,green:true},
  inventoryChanged:false,customerAssigned:false,minted:false,dispatchAuthorized:false};
}

test('independent dilution completes BEFORE the scheduled drop; existing stock fills the PO and room entrance with replay',async t=>{
 // A global collection exchange already completed before any Arena is due.
 // The scheduled drop does not call stageDilution or require a dilution request.
 const dilution=stageDilution();
 const macro=createMockMacroFulfillment({inventory:dilution.inventory,secret,random:()=>0});
 const drop=createDropFixture();
 assert.deepEqual(await drop.go(),{status:'waiting'});assert.equal(drop.calls.length,0);assert.equal(macro.summary().requests,0);
 drop.due();const status=await drop.go();assert.equal(status.status,'purchase_order_ready');
 const po=drop.po();assert.equal(po.paidQuantity,350);assert.equal(po.unpaidRoomQuantity,150);
 assert.equal(drop.writes(),1);assert.equal((await drop.go()).replay,true);assert.deepEqual(drop.po(),po);assert.equal(drop.writes(),1);
 const micro=stageMicro(po);
 const calls=[];
 const requestMacro=async req=>{calls.push([req.count,req.selection]);return macro.requestMacro(req);};
 const output=await executeMockArenaPurchaseOrder({orderId:po.purchaseOrderId,secret,requestMacro});
 assert.deepEqual(calls,[[490,'normal'],[10,'common'],[10,'normal']]);
 const receipt=gateEntrance(po,micro,dilution,output,macro.summary());
 const replay=await executeMockArenaPurchaseOrder({orderId:po.purchaseOrderId,secret,requestMacro:macro.requestMacro});
 assert.deepEqual(replay,output);assert.deepEqual(gateEntrance(po,micro,dilution,replay,macro.summary()),receipt);
 t.diagnostic(JSON.stringify({...receipt,dilutionCompletedBeforeDrop:true,arenaTriggeredDilution:false,replay:{poWrites:drop.writes(),macroRequests:macro.summary().requests,duplicateCards:0,dilutionDoubleLoadRejected:true}}));
});
test('unsettled payment or changed Edition prevents PO and downstream stages',async()=>{
 const held=createDropFixture();held.due();held.hold();assert.deepEqual(await held.go(),{status:'held'});assert.equal(held.po(),null);
 const changed=createDropFixture();changed.due();changed.changeEdition();await assert.rejects(changed.go(),/DROP_EDITION_SEAL_MISMATCH/);assert.equal(changed.po(),null);
});
test('insufficient third Macro batch and duplicate references prevent room entrance',async()=>{
 const d=stageDilution();
 // No staged stock is published to a room on failure; isolated adapter is discarded.
 const tiny=d.inventory.slice(0,509);
 const staged=createMockMacroFulfillment({inventory:tiny,secret,random:()=>0});
 await assert.rejects(executeMockArenaPurchaseOrder({orderId:'mock-insufficient',secret,requestMacro:staged.requestMacro}),/MOCK_INVENTORY_INSUFFICIENT/);
 assert.equal(d.inventory.length,1000);
 const duplicate=createMockMacroFulfillment({inventory:d.inventory,secret,random:()=>0});
 await assert.rejects(executeMockArenaPurchaseOrder({orderId:'mock-duplicate',secret,requestMacro:async req=>{
  const batch=await duplicate.requestMacro(req);return req.selection==='normal'&&req.count===490?{...batch,cards:[batch.cards[0],batch.cards[0],...batch.cards.slice(2)]}:batch;
 }}),/DUPLICATE_ORIGINAL_MACRO_CARD/);
});

test('two different scheduled rooms consume shared previously diluted Macro inventory without another dilution',async t=>{
 // This is one independent, global collection exchange before either drop.
 const sharedStock=[...rootStock,...Array.from({length:500},(_,i)=>({serial:'MOCK-ADDITIONAL-'+i,rarity:'Common'}))];
 const dilution=stageDilution(sharedStock);
 const macro=createMockMacroFulfillment({inventory:dilution.inventory,secret,random:()=>0});
 const first=createDropFixture();
 const nextEdition={...edition,editionId:987654322,editionNumber:2,firstCopy:20001,lastCopy:40000};
 const second=createDropFixture({fixtureShare:'share_987654322',fixtureManifestId:'MOCK-ONLY-SECOND-MANIFEST',fixtureEdition:nextEdition});
 for(const drop of [first,second])assert.deepEqual(await drop.go(),{status:'waiting'});
 assert.equal(macro.summary().requests,0);
 first.due();assert.equal((await first.go()).status,'purchase_order_ready');
 const firstPO=first.po(),firstMicro=stageMicro(firstPO);
 const firstOutput=await executeMockArenaPurchaseOrder({orderId:firstPO.purchaseOrderId,secret,requestMacro:macro.requestMacro});
 assert.equal(gateEntrance(firstPO,firstMicro,dilution,firstOutput,macro.summary()).roomEntrance.green,true);
 assert.deepEqual(await second.go(),{status:'waiting'});
 second.due();assert.equal((await second.go()).status,'purchase_order_ready');
 const secondPO=second.po(),secondMicro=stageMicro(secondPO,nextEdition);
 assert.notEqual(firstPO.purchaseOrderId,secondPO.purchaseOrderId);
 const secondOutput=await executeMockArenaPurchaseOrder({orderId:secondPO.purchaseOrderId,secret,requestMacro:macro.requestMacro});
 const refs=result=>result.roomProducts.flatMap(p=>p.kind==='original'?[p.macroCardRef]:[p.baseCardRef,p.bonusCardRef]);
 assert.equal(secondOutput.roomProducts.length,secondMicro.copies.length);
 assert.equal(secondOutput.roomProducts.filter(p=>p.kind==='second_chance').length,10);
 assert.equal(new Set([...refs(firstOutput),...refs(secondOutput)]).size,1020);
 const converted=new Set(dilution.replacement.map(c=>ref(c.serial)));
 assert.equal(refs(secondOutput).filter(r=>converted.has(r)).length,0); // no room-specific dilution requirement
 assert.deepEqual(macro.summary(),{remaining:480,reserved:1020,requests:6,mock:true,liveInventoryChanged:false});
 assert.equal(dilution.summary.before,dilution.summary.after);
 t.diagnostic(JSON.stringify({mode:'MOCK_ONLY',independentDilutionExchanges:1,arenaPurchaseOrders:2,roomPositions:1000,macroCardsStaged:1020,macroStockRemaining:480,secondRoomTriggeredDilution:false,duplicateCards:0,inventoryChanged:false}));
});
