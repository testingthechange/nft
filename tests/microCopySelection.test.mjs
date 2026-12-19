import test from 'node:test';
import assert from 'node:assert/strict';
import {planMicroCopySelection} from '../server/microCopySelection.mjs';
const fixture={edition:{id:2,first_copy_number:1,last_copy_number:20000,edition_quantity:20000},inventory:{album_edition:2,edition_quantity:20000,available_copies:19949,issued_copies:51,reserved_copies:0,held_copies:0},rarityInventory:{albumEdition:2,complete:true,verified:true,rareCopies:[{copyNumber:1,rarity:'Grail'},{copyNumber:77,rarity:'Rare'},{copyNumber:121,rarity:'Rare'},{copyNumber:777,rarity:'Legendary'}]},occupiedCopies:Array.from({length:51},(_,i)=>({copyNumber:i+1,state:'issued'})),quantity:200,selection:{mode:'common_sequential'}};
test('from existing 51 issued, Common resumes at 52 and skips designated rare numbers',()=>{const p=planMicroCopySelection(fixture);assert.equal(p.copyNumbers[0],52);assert.equal(p.copyNumbers.length,200);assert.equal(p.copyNumbers.at(-1),253);assert.ok(!p.copyNumbers.includes(77)&&!p.copyNumbers.includes(121));assert.equal(p.inventoryChanged,false);assert.equal(p.reservationAuthorized,false);});
test('high issued rare and held/reserved Common numbers do not advance or recycle sequence',()=>{const p=planMicroCopySelection({...fixture,inventory:{...fixture.inventory,issued_copies:52,reserved_copies:1,held_copies:1,available_copies:19946},occupiedCopies:[...fixture.occupiedCopies,{copyNumber:777,state:'issued'},{copyNumber:52,state:'reserved'},{copyNumber:53,state:'held'}],quantity:3});assert.deepEqual(p.copyNumbers,[54,55,56]);});
test('rare exact selection uses same supply and rejects issued, Common or duplicate copies',()=>{assert.deepEqual(planMicroCopySelection({...fixture,quantity:2,selection:{mode:'rare_exact',copyNumbers:[121,777]}}).copyNumbers,[121,777]);for(const copyNumbers of [[1,777],[52,777],[777,777]])assert.throws(()=>planMicroCopySelection({...fixture,quantity:2,selection:{mode:'rare_exact',copyNumbers}}),/RARE_UNAVAILABLE/);});
test('fail closed without complete approved map or reconciled occupancy',()=>{assert.throws(()=>planMicroCopySelection({...fixture,rarityInventory:{...fixture.rarityInventory,complete:false}}),/RARITY_MAP_REQUIRED/);assert.throws(()=>planMicroCopySelection({...fixture,occupiedCopies:[]}),/OCCUPIED_UNRECONCILED/);assert.throws(()=>planMicroCopySelection({...fixture,quantity:19949}),/ELIGIBLE_STOCK_INSUFFICIENT/);});
import {planArenaRoomDraft} from '../server/arenaRoomDraft.mjs';
test('room draft uses shared copy selection without authorizing reservation',()=>{const p=planArenaRoomDraft({room:{room_number:'BETA-001',album_edition:2,offer_quantity:200,distribution_type:'giveaway',drop_at:'2027-01-01T00:00:00Z',state:'draft'},edition:fixture.edition,micro:fixture.inventory,macro:{albumEdition:2,editionQuantity:20000,available:19949,globalAvailable:39000000,verified:true},microSelection:{rarityInventory:fixture.rarityInventory,occupiedCopies:fixture.occupiedCopies,selection:fixture.selection}});assert.equal(p.microSelection.copyNumbers.length,200);assert.equal(p.macroRequested,200);assert.equal(p.reservationAuthorized,false);});

test('all sequential is distinct from common-only and includes available recognized copies',()=>{
 const all=planMicroCopySelection({...fixture,quantity:80,selection:{mode:'all_sequential'}});
 assert.equal(all.copyNumbers[0],52);
 assert.ok(all.copyNumbers.includes(77)&&all.copyNumbers.includes(121));
 assert.equal(all.copyNumbers.at(-1),131);
 const common=planMicroCopySelection({...fixture,quantity:80});
 assert.ok(!common.copyNumbers.includes(77)&&!common.copyNumbers.includes(121));
});
