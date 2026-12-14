import test from 'node:test';
import assert from 'node:assert/strict';
import {createStandardGatheringMacroBridge} from '../server/standardGatheringMacroBridge.mjs';
import {buildNftGatheringBoard} from '../server/nftGatheringBoard.mjs';

const verifiedRegistration={verified:true,record:{
 registration_id:'R1',album_id:'ALBUM-1',album_copy_number:'COPY-1'
}};
const mystery={confirmed:true,registrationId:'R1',albumId:'ALBUM-1',copyNumber:'COPY-1',
 assignmentRef:'assignment-1',releaseId:'release-1',characterCode:'character-1',rarityTier:'Common',
 frontArtwork:'front-1',backArtwork:'back-1'};
test('standard registration requests one confirmed mystery into Gathering Board before NFT push',async()=>{
 let calls=0;
 const bridge=createStandardGatheringMacroBridge({requestMacro:async request=>{
  calls++;assert.deepEqual(request,{registrationId:'R1',albumId:'ALBUM-1',copyNumber:'COPY-1',quantity:1,requestId:JSON.stringify(['standard-mystery','R1','ALBUM-1','COPY-1'])});return mystery;
 }});
 const result=await bridge({verifiedRegistration});
 assert.equal(calls,1);
 assert.equal(result.readyForDownstreamValidation,true);
 assert.equal(result.nftPushed,false);
 assert.equal(result.board.groups.macroMystery.frontArtwork.value,'front-1');
 assert.equal(result.board.groups.macroMystery.backArtwork.value,'back-1');
 assert.equal(result.board.groups.macroMystery.assignmentRef.value,'assignment-1');
 assert.equal(result.board.groups.registration.copyNumber.value,'COPY-1');
});
test('unconfirmed, cross-copy, or artwork-incomplete assignments fail closed',async()=>{
 for(const assignment of [{...mystery,confirmed:false},{...mystery,copyNumber:'OTHER'},{...mystery,backArtwork:null}]){
  const bridge=createStandardGatheringMacroBridge({requestMacro:async()=>assignment});
  await assert.rejects(bridge({verifiedRegistration}),/STANDARD_MACRO_CONFIRMATION_REQUIRED|INVALID_CONFIRMED_MACRO_ASSIGNMENT/);
 }
});
test('mock/unverified registration cannot invoke Macro',async()=>{
 let called=false;
 const bridge=createStandardGatheringMacroBridge({requestMacro:async()=>{called=true;return mystery;}});
 await assert.rejects(bridge({verifiedRegistration:{verified:false,record:verifiedRegistration.record}}),/VERIFIED_STANDARD_REGISTRATION_REQUIRED/);
 assert.equal(called,false);
});
test('legacy Gathering Board remains valid without Macro and shows empty mystery slots',()=>{
 const board=buildNftGatheringBoard({verifiedRegistration});
 assert.equal(board.groups.macroMystery.assignmentRef.status,'not_connected');
 assert.equal(board.groups.macroMystery.frontArtwork.value,null);
});
test('multiple copies are independent requests, not a new odds decision',async()=>{
 const calls=[];
 const bridge=createStandardGatheringMacroBridge({requestMacro:async r=>{
  calls.push(r.copyNumber);return {...mystery,...r,assignmentRef:'assign-'+r.copyNumber};
 }});
 for(const copy of ['COPY-1','COPY-2'])await bridge({verifiedRegistration:{
  verified:true,record:{...verifiedRegistration.record,album_copy_number:copy}
 }});
 assert.deepEqual(calls,['COPY-1','COPY-2']);
});
