import test from "node:test";
import assert from "node:assert/strict";
import {runFakeMacroDilutionPing,fakeMacroCommonPing} from "../server/dilutionMockMacroPing.mjs";
import {buildDilutionCommonRequest} from "../server/dilutionMacroConnection.mjs";

test("fake Macro ping supplies exactly 100 Common and Dilution reformats and returns exactly 100",()=>{
 const r=runFakeMacroDilutionPing();
 assert.equal(r.requested,100);
 assert.equal(r.received,100);
 assert.equal(r.reformatted,100);
 assert.equal(r.returned,100);
 assert.equal(r.macroIntakeRarity,"Common");
 assert.equal(r.randomPrintMode,"NORMAL_MACRO_RANDOM");
 assert.equal(r.collection2Breakdown.reduce((n,x)=>n+x.quantity,0),100);
 assert.equal(new Set(r.reformattedCards.map(x=>x.sourceCardId)).size,100);
 assert.equal(new Set(r.reformattedCards.map(x=>x.collection2Serial)).size,100);
 assert.equal(r.reformattedCards.filter(x=>x.macroIntakeRarity!=="Common").length,0);
 assert.equal(r.fakeOnly,true);
 assert.equal(r.inventoryChanged,false);
 assert.equal(r.journalWritten,false);
 assert.equal(r.printAuthorized,false);
 assert.equal(r.execute,false);
});
test("fake Macro refuses any quantity other than 100",()=>{
 const req=buildDilutionCommonRequest({requestId:"BAD",quantity:99});
 assert.throws(()=>fakeMacroCommonPing(req),/REQUIRES_100_COMMON/);
});
