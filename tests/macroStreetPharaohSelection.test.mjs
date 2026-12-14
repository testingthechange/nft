import test from 'node:test';
import assert from 'node:assert/strict';
import {selectStreetPharaohCard} from '../server/macroStreetPharaohSelection.mjs';

const a='11111111-1111-4111-8111-111111111111';
const b='22222222-2222-4222-8222-222222222222';
const snapshot={schemaVersion:'macro.street-pharaohs.inventory.v1',
 collectionCode:'STREET-PHARAOHS',active:true,
 releases:[{releaseId:a,rarityTier:'Common',available:9},
  {releaseId:b,rarityTier:'Rare',available:1}],
 inventoryChanged:false,distributionAuthorized:false};
test('Collection One draw weighs cards by remaining quantities, not rarity config',()=>{
 const common=selectStreetPharaohCard({snapshot,draw:()=>8});
 const rare=selectStreetPharaohCard({snapshot,draw:()=>9});
 assert.equal(common.selectedReleaseId,a);
 assert.equal(rare.selectedReleaseId,b);
 assert.equal(rare.rarityTier,'Rare');
 assert.equal(rare.totalAvailableAtRead,10);
 assert.equal(rare.inventoryChanged,false);
 assert.equal(rare.reservationAuthorized,false);
});
test('disabled Collection One cannot print',()=>{
 assert.equal(selectStreetPharaohCard({snapshot:{...snapshot,active:false}}).status,'distribution_disabled');
});
test('wrong collection and malformed balances cannot print',()=>{
 assert.throws(()=>selectStreetPharaohCard({snapshot:{...snapshot,collectionCode:'SANDBOX-PHARAOHS'}}),/INVALID_STREET_PHARAOHS_SNAPSHOT/);
 assert.throws(()=>selectStreetPharaohCard({snapshot:{...snapshot,releases:[{releaseId:a,rarityTier:'Common',available:-1}]}}),/INVALID_STREET_PHARAOHS_RELEASE/);
});
test('empty Street Pharaohs pool has no selection',()=>{
 assert.equal(selectStreetPharaohCard({snapshot:{...snapshot,releases:[]}}).status,'inventory_unavailable');
});
