import test from "node:test";
import assert from "node:assert/strict";
import {buildDilutionCommonRequest,validateMacroCommonResponse,buildDilutionMacroReturn,validateMacroReturnAck} from "../server/dilutionMacroConnection.mjs";

test("Step 0 builds an inert X-Common request",()=>{
 const r=buildDilutionCommonRequest({requestId:"DIL-001",quantity:3});
 assert.equal(r.requestedQuantity,3); assert.equal(r.requestedRarity,"Common"); assert.equal(r.execute,false);
});
test("Macro source response must match requested X Common cards exactly",()=>{
 const req=buildDilutionCommonRequest({requestId:"DIL-001",quantity:2});
 const response={schemaVersion:"macro.dilution.common-response.v1",requestId:"DIL-001",sourceCollectionCode:"STREET-PHARAOHS",rarity:"Common",quantity:2,cards:[{sourceCardId:"a",sourceSerial:"C1-1",collectionCode:"STREET-PHARAOHS",rarity:"Common"},{sourceCardId:"b",sourceSerial:"C1-2",collectionCode:"STREET-PHARAOHS",rarity:"Common"}]};
 assert.equal(validateMacroCommonResponse(req,response).quantityReceived,2);
 assert.throws(()=>validateMacroCommonResponse(req,{...response,quantity:1}),/MISMATCH/);
});
test("Dilution returns same source card set as X Collection 2 Common-intake units",()=>{
 const req=buildDilutionCommonRequest({requestId:"DIL-002",quantity:2});
 const receipt=validateMacroCommonResponse(req,{schemaVersion:"macro.dilution.common-response.v1",requestId:"DIL-002",sourceCollectionCode:"STREET-PHARAOHS",rarity:"Common",quantity:2,cards:[{sourceCardId:"a",sourceSerial:"C1-1",collectionCode:"STREET-PHARAOHS",rarity:"Common"},{sourceCardId:"b",sourceSerial:"C1-2",collectionCode:"STREET-PHARAOHS",rarity:"Common"}]});
 const ret=buildDilutionMacroReturn({receipt,cards:[{sourceCardId:"a",collection2Serial:"C2-1",characterCode:"SBX-01",collectionRarity:"Legendary",collectionCode:"SANDBOX-PHARAOHS",macroIntakeRarity:"Common"},{sourceCardId:"b",collection2Serial:"C2-2",characterCode:"SBX-02",collectionRarity:"Ultra Rare",collectionCode:"SANDBOX-PHARAOHS",macroIntakeRarity:"Common"}]});
 assert.equal(ret.quantity,2); assert.equal(ret.randomPrintMode,"NORMAL_MACRO_RANDOM"); assert.equal(ret.execute,false);
 assert.throws(()=>buildDilutionMacroReturn({receipt,cards:[{sourceCardId:"a",collection2Serial:"C2-1",characterCode:"SBX-01",collectionRarity:"Legendary",collectionCode:"SANDBOX-PHARAOHS",macroIntakeRarity:"Common"}]}),/QUANTITY/);
});
test("Macro return acknowledgment must match X and preserve Common intake and normal random mode",()=>{
 const req=buildDilutionCommonRequest({requestId:"DIL-003",quantity:1});
 const receipt=validateMacroCommonResponse(req,{schemaVersion:"macro.dilution.common-response.v1",requestId:"DIL-003",sourceCollectionCode:"STREET-PHARAOHS",rarity:"Common",quantity:1,cards:[{sourceCardId:"a",sourceSerial:"C1-1",collectionCode:"STREET-PHARAOHS",rarity:"Common"}]});
 const ret=buildDilutionMacroReturn({receipt,cards:[{sourceCardId:"a",collection2Serial:"C2-1",characterCode:"SBX-01",collectionRarity:"Legendary",collectionCode:"SANDBOX-PHARAOHS",macroIntakeRarity:"Common"}]});
 assert.equal(validateMacroReturnAck(ret,{schemaVersion:"macro.dilution.return-ack.v1",requestId:"DIL-003",acceptedQuantity:1,intakeRarity:"Common",collectionCode:"SANDBOX-PHARAOHS",randomPrintMode:"NORMAL_MACRO_RANDOM",accepted:false,printAuthorized:false}).verified,true);
});
