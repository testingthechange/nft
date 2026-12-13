import test from 'node:test';
import assert from 'node:assert/strict';
import {assembleProduct} from '../server/productAssemblyBoard.mjs';
const identity={registrationId:'1',albumId:'album',copyNumber:'copy-1'};
const micro={...identity,verifiedRegistration:true,nftConfirmed:true};
const macro={...identity,confirmed:true,assignmentRef:'assignment',releaseId:'release',characterCode:'character',rarityTier:'Common'};
test('waits for both branches',()=>{
 assert.equal(assembleProduct({micro}).status,'waiting_for_macro');
 assert.equal(assembleProduct({micro,macro:{...macro,confirmed:false}}).ready,false);
 assert.equal(assembleProduct({micro:{...micro,nftConfirmed:false},macro}).status,'waiting_for_nft');
});
test('rejects mismatched or unverified identity',()=>{
 assert.throws(()=>assembleProduct({micro,macro:{...macro,copyNumber:'copy-2'}}),/ASSEMBLY_IDENTITY_MISMATCH/);
 assert.throws(()=>assembleProduct({micro:{...micro,verifiedRegistration:false},macro}),/VERIFIED_MICRO_REQUIRED/);
 assert.throws(()=>assembleProduct({micro,macro:{...macro,assignmentRef:''}}),/CONFIRMED_MYSTERY_REQUIRED/);
});
test('assembles matching confirmed results deterministically without authorizing delivery',()=>{
 const result=assembleProduct({micro,macro});
 assert.equal(result.ready,true);
 assert.equal(result.mystery.assignmentRef,'assignment');
 assert.equal(result.deliveryAuthorized,false);
 assert.deepEqual(result,assembleProduct({micro,macro}));
});
