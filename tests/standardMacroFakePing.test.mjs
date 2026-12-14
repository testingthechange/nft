import test from 'node:test';
import assert from 'node:assert/strict';
import {createStandardGatheringMacroBridge} from '../server/standardGatheringMacroBridge.mjs';
import {createMockMacroFulfillment} from '../server/macro/mockMacroFulfillment.mjs';

test('fake Standard PO travels through Macro fulfillment and returns one linked Mystery to Gathering',async()=>{
 const stock=[{serial:'FAKE-1',rarity:'Common'},{serial:'FAKE-2',rarity:'Rare'}];
 const macro=createMockMacroFulfillment({inventory:stock,secret:'test-only-secret-not-for-production-123',random:()=>0});
 const registration={verified:true,record:{registration_id:'FAKE-REG',album_id:'FAKE-ALBUM',album_copy_number:'FAKE-COPY'}};
 const bridge=createStandardGatheringMacroBridge({requestMacro:async po=>{
  assert.equal(po.quantity,1);
  const response=await macro.requestMacro({requestId:po.requestId,count:po.quantity,selection:'normal'});
  assert.equal(response.mock,true);
  assert.equal(response.requestId,po.requestId);
  assert.equal(response.cards.length,1);
  const card=response.cards[0];
  // Fixture artwork and identity projection; never used by runtime.
  return {confirmed:true,registrationId:po.registrationId,albumId:po.albumId,copyNumber:po.copyNumber,
   assignmentRef:card.cardRef,releaseId:'FAKE-RELEASE',characterCode:'FAKE-CHARACTER',
   rarityTier:card.rarity,frontArtwork:'fake-front',backArtwork:'fake-back'};
 }});
 const first=await bridge({verifiedRegistration:registration});
 const retry=await bridge({verifiedRegistration:registration});
 assert.equal(first.board.groups.registration.copyNumber.value,'FAKE-COPY');
 assert.equal(first.board.groups.macroMystery.rarityTier.value,'Common');
 assert.match(first.board.groups.macroMystery.assignmentRef.value,/^MOCK-/);
 assert.equal(retry.board.groups.macroMystery.assignmentRef.value,first.board.groups.macroMystery.assignmentRef.value);
 assert.equal(first.nftPushed,false);
 assert.equal(first.inventoryChangedByBridge,false);
 assert.deepEqual(macro.summary(),{remaining:1,reserved:1,requests:1,mock:true,liveInventoryChanged:false});
});
