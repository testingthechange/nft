import {buildDilutionCommonRequest,validateMacroCommonResponse,buildDilutionMacroReturn} from "./dilutionMacroConnection.mjs";

const COLLECTION_CODE = "SANDBOX-PHARAOHS";
const SOURCE_COLLECTION = "STREET-PHARAOHS";

// In-process fake Macro only. Deterministic fixture refs; no network, DB, reserve or print.
export function fakeMacroCommonPing(request) {
  if (request?.execute !== false || request?.requestedRarity !== "Common" ||
      request?.sourceCollectionCode !== SOURCE_COLLECTION ||
      !Number.isSafeInteger(request?.requestedQuantity) || request.requestedQuantity !== 100)
    throw Error("FAKE_MACRO_PING_REQUIRES_100_COMMON");
  const cards = Array.from({length:100},(_,i)=>({
    sourceCardId:`MOCK-C1-COMMON-${String(i+1).padStart(6,"0")}`,
    sourceSerial:`C1-COMMON-${String(i+1).padStart(6,"0")}`,
    collectionCode:SOURCE_COLLECTION,
    rarity:"Common"
  }));
  return Object.freeze({
    schemaVersion:"macro.dilution.common-response.v1",
    requestId:request.requestId,
    sourceCollectionCode:SOURCE_COLLECTION,
    rarity:"Common",
    quantity:cards.length,
    cards:Object.freeze(cards),
    fake:true,
    execute:false
  });
}

// These five Collection 2 character allocations already exist in Directus.
// Serial ranges are assigned deterministically in character-code order.
const collection2Allocation = Object.freeze([
  {characterCode:"SBX-01",rarity:"Legendary",quantity:1},
  {characterCode:"SBX-02",rarity:"Ultra Rare",quantity:4},
  {characterCode:"SBX-03",rarity:"Medium Rare",quantity:10},
  {characterCode:"SBX-04",rarity:"Rare",quantity:25},
  {characterCode:"SBX-05",rarity:"Uncommon",quantity:60}
]);

export function runFakeMacroDilutionPing({requestId="MOCK-DILUTION-100"}={}) {
  const request=buildDilutionCommonRequest({requestId,quantity:100});
  const fakeMacroResponse=fakeMacroCommonPing(request);
  const receipt=validateMacroCommonResponse(request,fakeMacroResponse);
  let offset=0;
  const reformatted=[];
  for(const allocation of collection2Allocation){
    for(let n=1;n<=allocation.quantity;n++){
      const source=receipt.receivedCardRefs[offset++];
      reformatted.push({
        sourceCardId:source.sourceCardId,
        collectionCode:COLLECTION_CODE,
        collection2Serial:`C2-${allocation.characterCode}-${String(n).padStart(6,"0")}`,
        characterCode:allocation.characterCode,
        collectionRarity:allocation.rarity,
        macroIntakeRarity:"Common"
      });
    }
  }
  if(offset!==receipt.quantityReceived || reformatted.length!==100)
    throw Error("COLLECTION_2_REFORMAT_TOTAL_MISMATCH");
  const macroReturn=buildDilutionMacroReturn({receipt,cards:reformatted});
  return Object.freeze({
    mode:"FAKE_MACRO_PING",
    request,
    fakeMacroResponse,
    receipt,
    collection2Breakdown:collection2Allocation,
    reformattedCards:Object.freeze(reformatted),
    macroReturn,
    requested:100,
    received:receipt.quantityReceived,
    reformatted:reformatted.length,
    returned:macroReturn.quantity,
    macroIntakeRarity:macroReturn.macroIntakeRarity,
    randomPrintMode:macroReturn.randomPrintMode,
    fakeOnly:true,
    inventoryChanged:false,
    journalWritten:false,
    printAuthorized:false,
    execute:false
  });
}
