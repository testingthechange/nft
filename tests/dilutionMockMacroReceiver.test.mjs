import test from "node:test";
import assert from "node:assert/strict";
import {runMockDilutionReturn,receiveMockDilutionCommon} from "../server/dilutionMockMacroReceiver.mjs";
test("adds 100 returned Common units to existing mock pool without inspecting collection metadata",()=>{
 const existing={macroIntakeRarity:"Common",opaque:"existing"};
 const {dilution,intake}=runMockDilutionReturn({remainingCommon:[existing]});
 assert.equal(intake.acceptedQuantity,100);
 assert.equal(intake.remainingCommon.length,101);
 assert.equal(intake.remainingCommon[0],existing);
 assert.deepEqual(intake.remainingCommon.slice(1),dilution.macroReturn.cards);
 assert.equal(intake.outstandingQuantity,0);
 assert.equal(intake.randomPrintMode,"NORMAL_MACRO_RANDOM");
 assert.equal(intake.inventoryChanged,false);
 assert.equal(intake.printAuthorized,false);
 const args={requestId:dilution.request.requestId,outstandingQuantity:100,remainingCommon:[],returnedBatch:dilution.macroReturn};
 assert.throws(()=>receiveMockDilutionCommon({...args,receivedRequests:intake.receivedRequests}),/REJECTED/);
 assert.throws(()=>receiveMockDilutionCommon({...args,outstandingQuantity:99}),/REJECTED/);
 assert.throws(()=>receiveMockDilutionCommon({...args,returnedBatch:{...args.returnedBatch,macroIntakeRarity:"Rare"}}),/REJECTED/);
});
