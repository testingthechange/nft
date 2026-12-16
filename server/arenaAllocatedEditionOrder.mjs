import {createHash} from 'node:crypto';
// Edition and copy-range identity only; no inventory dispatch, PO quantity policy or mint authorization.
const pos=n=>Number.isSafeInteger(n)&&n>0;
const keys=['editionId','editionNumber','quantity','firstCopy','lastCopy','backsideColor'];
export function verifySealedEditionOrder({albumId,manifestId,edition,capacity,ceiling,order}={}){
 const fail=()=>{throw Error('ARENA_EDITION_PO_MISMATCH');};
 if(!edition||!keys.slice(0,-1).every(k=>pos(edition[k]))||edition.lastCopy-edition.firstCopy+1!==edition.quantity||
 !/^#[0-9a-f]{6}$/i.test(edition.backsideColor??'')||!pos(capacity)||!pos(ceiling)||capacity>ceiling||ceiling>edition.quantity||
 !order||order.schema!=='arena.purchase-order.v1'||order.albumId!==albumId||order.manifestId!==manifestId||
 !order.microEdition||keys.some(k=>order.microEdition[k]!==edition[k])||
 order.roomCapacity!==capacity||order.reservedCopyQuantity!==ceiling||order.inventoryDispatchAuthorized!==false)fail();
 const range=order.reservedCopyRange;
 if(!range||!pos(range.first)||!pos(range.last)||range.first<edition.firstCopy||range.last>edition.lastCopy||range.last-range.first+1!==ceiling||
 !Number.isSafeInteger(order.paidQuantity)||order.paidQuantity<0||order.paidQuantity>capacity||
 order.unpaidRoomQuantity!==capacity-order.paidQuantity||order.unfilledReservedQuantity!==ceiling-order.paidQuantity||
 !Array.isArray(order.paidSlots)||order.paidSlots.length!==order.paidQuantity||
 !Number.isFinite(Date.parse(order.dropAt))||!Number.isFinite(Date.parse(order.frozenAt))||Date.parse(order.frozenAt)<Date.parse(order.dropAt))fail();
 const paid=new Map();
 let lastSlot=0;
 for(const p of order.paidSlots){
  if(!pos(p?.slotNumber)||p.slotNumber<=lastSlot||p.slotNumber>capacity||typeof p.orderId!=='string'||!p.orderId)fail();
  paid.set(p.slotNumber,p.orderId);lastSlot=p.slotNumber;
 }
 const payload={schema:order.schema,albumId,manifestId,dropAt:order.dropAt,frozenAt:order.frozenAt,
  microEdition:Object.fromEntries(keys.map(k=>[k,edition[k]])),roomCapacity:capacity,reservedCopyQuantity:ceiling,
  reservedCopyRange:{first:range.first,last:range.last},paidQuantity:order.paidQuantity,unpaidRoomQuantity:order.unpaidRoomQuantity,
  unfilledReservedQuantity:order.unfilledReservedQuantity,paidSlots:[...paid].map(([slotNumber,orderId])=>({slotNumber,orderId})),inventoryDispatchAuthorized:false};
 if(order.purchaseOrderId!=='arena-po-'+createHash('sha256').update(JSON.stringify(payload)).digest('hex'))fail();
 return {purchaseOrderId:order.purchaseOrderId,copyRange:{first:range.first,last:range.last},paidQuantity:order.paidQuantity};
}
export function verifyAllocatedEditionOrder({albumId,manifestId,edition,capacity,ceiling,order,assignments}={}){
 const verified=verifySealedEditionOrder({albumId,manifestId,edition,capacity,ceiling,order});
 const fail=()=>{throw Error('ARENA_EDITION_PO_MISMATCH');};
 const range=verified.copyRange;
 const paid=new Map(order.paidSlots.map(p=>[p.slotNumber,p.orderId]));
 if(!Array.isArray(assignments)||assignments.length!==ceiling)fail();
 const slots=new Set(),copies=new Set();
 for(const a of assignments){
  if(!pos(a?.slotNumber)||a.slotNumber>ceiling||slots.has(a.slotNumber)||!pos(a.copyNumber)||a.copyNumber<range.first||
  a.copyNumber>range.last||copies.has(a.copyNumber)||a.paid!==paid.has(a.slotNumber)||a.orderId!==(paid.get(a.slotNumber)??null))fail();
  slots.add(a.slotNumber);copies.add(a.copyNumber);
 }
 return {purchaseOrderId:order.purchaseOrderId,copyRange:{first:range.first,last:range.last},paidQuantity:order.paidQuantity};
}

