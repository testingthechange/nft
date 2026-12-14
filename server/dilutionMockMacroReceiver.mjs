// Mock-only Macro intake. Collection-specific metadata is opaque to Macro.
import {runFakeMacroDilutionPing} from "./dilutionMockMacroPing.mjs";
export function receiveMockDilutionCommon({requestId, outstandingQuantity, remainingCommon, returnedBatch, receivedRequests=[]}) {
  if (!Array.isArray(remainingCommon) || !Array.isArray(receivedRequests) ||
      typeof requestId !== "string" || !requestId.trim() ||
      receivedRequests.includes(requestId) ||
      !Number.isSafeInteger(outstandingQuantity) || outstandingQuantity <= 0 ||
      returnedBatch?.schemaVersion !== "dilution.macro.common-return.v1" ||
      returnedBatch.execute !== false || returnedBatch.requestId !== requestId ||
      returnedBatch.quantity !== outstandingQuantity ||
      returnedBatch.macroIntakeRarity !== "Common" ||
      !Array.isArray(returnedBatch.cards) || returnedBatch.cards.length !== outstandingQuantity ||
      returnedBatch.cards.some(c=>c?.macroIntakeRarity !== "Common"))
    throw Error("MOCK_COMMON_RETURN_REJECTED");
  return Object.freeze({
    remainingCommon:Object.freeze([...remainingCommon,...returnedBatch.cards]),
    receivedRequests:Object.freeze([...receivedRequests,requestId]),
    acceptedQuantity:outstandingQuantity,
    outstandingQuantity:0,
    randomPrintMode:"NORMAL_MACRO_RANDOM",
    fakeOnly:true, inventoryChanged:false, printAuthorized:false, execute:false
  });
}
// Explicit test harness only. No live pool, no random draw, no persistence.
export function runMockDilutionReturn({remainingCommon=[],requestId="MOCK-DILUTION-100"}={}) {
  const dilution=runFakeMacroDilutionPing({requestId});
  const intake=receiveMockDilutionCommon({requestId,outstandingQuantity:dilution.received,remainingCommon,returnedBatch:dilution.macroReturn});
  return {dilution,intake};
}
