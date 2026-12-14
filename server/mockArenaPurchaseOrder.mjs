import {prepareSecondChanceProducts} from './secondChanceProduct.mjs';
// Test-only Room Ping. 500 positions: 490 original cards + 10 paired bonus products.
// Second Chance internally requests 10 Common, reformats, then requests 10 normal-odds bonus cards.
export async function executeMockArenaPurchaseOrder({orderId='MOCK-ARENA-500',roomCeiling=500,secret,requestMacro}={}){
 if(typeof orderId!=='string'||!orderId.trim()||roomCeiling!==500||typeof requestMacro!=='function')throw Error('INVALID_MOCK_ARENA_PURCHASE_ORDER');
 const secondChanceCount=Math.floor(roomCeiling*0.02);
 const originalCount=roomCeiling-secondChanceCount;
 const originalRequestId=orderId+':original';
 const originalBatch=await requestMacro({requestId:originalRequestId,count:originalCount,selection:'normal'});
 if(originalBatch?.requestId!==originalRequestId||!Array.isArray(originalBatch.cards)||originalBatch.cards.length!==originalCount||originalBatch.cards.some(c=>!c?.reserved||typeof c.cardRef!=='string'||!c.cardRef.trim()))throw Error('INVALID_ORIGINAL_MACRO_BATCH');
 const originalRefs=originalBatch.cards.map(c=>c.cardRef);
 if(new Set(originalRefs).size!==originalRefs.length)throw Error('DUPLICATE_ORIGINAL_MACRO_CARD');
 const second=await prepareSecondChanceProducts({orderId:orderId+':second-chance',count:secondChanceCount,secret,requestMacro});
 const allRefs=[...originalRefs,...second.products.flatMap(p=>[p.baseCardRef,p.bonusCardRef])];
 if(new Set(allRefs).size!==allRefs.length)throw Error('MOCK_ROOM_CARD_REUSE');
 const roomProducts=[
  ...originalRefs.map((cardRef,i)=>({position:i+1,kind:'original',macroCardRef:cardRef})),
  ...second.products.map((p,i)=>({position:originalCount+i+1,kind:'second_chance',baseCardRef:p.baseCardRef,secondChanceSerial:p.secondChanceSerial,bonusCardRef:p.bonusCardRef}))
 ];
 if(roomProducts.length!==roomCeiling||second.products.length!==secondChanceCount)throw Error('MOCK_ROOM_POSITION_RECONCILIATION_FAILED');
 return Object.freeze({mode:'mock',orderId,roomCeiling,workOrder:{originalMacroCards:originalCount,secondChanceProducts:secondChanceCount,totalRoomPositions:roomCeiling},roomProducts,inventoryAccounting:{originalMacroUnits:originalCount,secondChanceBaseCommonUnits:secondChanceCount,secondChanceBonusMysteryUnits:secondChanceCount,totalInventoryUnits:originalCount+secondChanceCount*2,albumCopies:roomCeiling},roomReentryGreen:true,issued:false,liveInventoryChanged:false});
}
