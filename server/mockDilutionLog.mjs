import {runFakeMacroDilutionPing} from "./dilutionMockMacroPing.mjs";
import {receiveMockDilutionCommon} from "./dilutionMockMacroReceiver.mjs";
// Isolated mock accounting: the opening pool consists of the 100 fixture units.
export function buildMockDilutionLog(){
 const d=runFakeMacroDilutionPing();
 const opening=d.fakeMacroResponse.cards;
 const outgoing=new Set(d.receipt.receivedCardRefs.map(c=>c.sourceCardId));
 const remaining=opening.filter(c=>!outgoing.has(c.sourceCardId));
 const intake=receiveMockDilutionCommon({requestId:d.request.requestId,outstandingQuantity:d.received,remainingCommon:remaining,returnedBatch:d.macroReturn});
 const before=opening.length,after=intake.remainingCommon.length;
 if(before!==after || before-remaining.length!==intake.acceptedQuantity)throw Error("MOCK_DILUTION_UNBALANCED");
 return {schemaVersion:"mock.dilution.log.v1",requestId:d.request.requestId,mockOnly:true,openingCommon:before,outgoingCommon:before-remaining.length,returnedCommon:intake.acceptedQuantity,closingCommon:after,netChange:after-before,collection1Before:before,collection1After:remaining.length,collection2Before:0,collection2After:intake.acceptedQuantity,breakdown:d.collection2Breakdown,liveLedgerPosted:false};
}
