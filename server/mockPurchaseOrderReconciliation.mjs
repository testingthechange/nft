// Mock PO reconciliation only. Reservations are not ledger debits or confirmed prints.
export function reconcileMockPurchaseOrder({orderId,roomProducts,inventoryCards}={}){
 if(typeof orderId!=='string'||!orderId.trim()||!Array.isArray(roomProducts)||roomProducts.length!==500||!Array.isArray(inventoryCards)||inventoryCards.length!==510)throw Error('INVALID_MOCK_PO');
 const byRef=new Map();
 for(const card of inventoryCards){
  if(typeof card?.cardRef!=='string'||!card.cardRef.trim()||byRef.has(card.cardRef)||typeof card.rarity!=='string'||!card.rarity.trim())throw Error('INVALID_PO_INVENTORY_CARD');
  byRef.set(card.cardRef,card);
 }
 const used=[];
 for(const product of roomProducts){
  const refs=product.kind==='original'?[product.macroCardRef]:[product.baseCardRef,product.bonusCardRef];
  if(refs.some(ref=>!byRef.has(ref)))throw Error('PO_CARD_REFERENCE_NOT_FOUND');
  used.push(...refs);
 }
 if(used.length!==510||new Set(used).size!==510||used.some(ref=>!byRef.has(ref)))throw Error('PO_INVENTORY_RECONCILIATION_FAILED');
 const counts={};
 for(const ref of used){
  const card=byRef.get(ref);
  const key=card.rarity;
  counts[key]=(counts[key]??0)+1;
 }
 return Object.freeze({
  schemaVersion:'mock.purchase-order.inventory-reconciliation.v1',
  orderId,roomPositions:roomProducts.length,
  originalCards:roomProducts.filter(p=>p.kind==='original').length,
  secondChanceProducts:roomProducts.filter(p=>p.kind==='second_chance').length,
  inventoryUnitsReserved:used.length,
  inventoryUnitsConfirmed:0,
  reservationByRarity:counts,
  ledgerDebitPosted:false,
  mock:true
 });
}
