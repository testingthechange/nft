// Explicit mock-only Cereal PO report. No database access or ledger writes.
export function readMockPurchaseOrderReport(){
 return Object.freeze({ok:true,mode:'MOCK_ONLY',schemaVersion:'cereal.mock-po.v1',
  orderId:'MOCK-ARENA-500',roomPositions:500,originalMacroCards:490,
  secondChanceProducts:10,secondChanceBaseCommonCards:10,
  secondChanceBonusMysteryCards:10,inventoryUnitsReserved:510,
  inventoryUnitsConfirmed:0,ledgerDebitsPosted:false,
  note:'Mock quantities only. Actual rarity/character breakdown requires fulfilled card references.'});
}
