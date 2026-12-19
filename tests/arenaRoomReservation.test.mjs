import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaRoomReservationPolicy,macroMatchesRoomSelection} from '../server/arenaRoomReservationPolicy.mjs';
import {planMicroCopySelection} from '../server/microCopySelection.mjs';
import {selectAvailableCollection1Candidate} from '../server/macro/collection1AvailableSelector.mjs';
import {runArenaRoomReservation,dryRunArenaRoomReservation,installArenaRoomReservationControls} from '../server/arenaPairedJournalWriter.mjs';
const free={distributionType:'giveaway',priceCents:0,microSelection:'common_sequential',macroSelection:'common'};
test('free giveaway cannot consume recognized Micro or rare Macro',()=>{
 assert.deepEqual(arenaRoomReservationPolicy(free).macroSelector,{selection:'common'});
 for(const p of [{microSelection:'recognized_sequential'},{macroSelection:'Rare'},{priceCents:1}])assert.throws(()=>arenaRoomReservationPolicy({...free,...p}),/COMMON_ONLY/);
});
test('collector offers have fixed positive price and at least one rare component',()=>{
 const paid={...free,distributionType:'purchase_offer',priceCents:3000};
 assert.throws(()=>arenaRoomReservationPolicy(paid),/RARITY_REQUIRED/);
 assert.equal(arenaRoomReservationPolicy({...paid,microSelection:'recognized_sequential'}).microSelection,'recognized_sequential');
 assert.deepEqual(arenaRoomReservationPolicy({...paid,macroSelection:'Legendary'}).macroSelector,{selection:'tier',rarityTier:'Legendary'});
 assert.deepEqual(arenaRoomReservationPolicy({...paid,macroSelection:'rare_and_above'}).macroSelector,{selection:'rare_and_above'});
 assert.equal(macroMatchesRoomSelection('Uncommon','rare_and_above'),false);
 assert.equal(macroMatchesRoomSelection('Ultra Grail','rare_and_above'),true);
 assert.throws(()=>arenaRoomReservationPolicy({...paid,macroSelection:'Rare',priceCents:0}));
});
test('recognized selection excludes issued/held/reserved from the common edition inventory',()=>{
 const edition={id:2,edition_quantity:20000,first_copy_number:1,last_copy_number:20000};
 const inventory={album_edition:2,edition_quantity:20000,available_copies:19997,issued_copies:1,held_copies:1,reserved_copies:1};
 const occupiedCopies=[{copyNumber:55,state:'issued'},{copyNumber:77,state:'held'},{copyNumber:88,state:'reserved'}];
 const rarityInventory={verified:true,complete:true,albumEdition:2,rareCopies:[55,77,88,121,123,777].map(copyNumber=>({copyNumber,rarity:'recognized_pattern'}))};
 const base={edition,inventory,occupiedCopies,rarityInventory,quantity:3};
 assert.deepEqual(planMicroCopySelection({...base,selection:{mode:'recognized_sequential'}}).copyNumbers,[121,123,777]);
 assert.deepEqual(planMicroCopySelection({...base,selection:{mode:'common_sequential'}}).copyNumbers,[1,2,3]);
 assert.throws(()=>planMicroCopySelection({...base,quantity:4,selection:{mode:'recognized_sequential'}}),/ELIGIBLE_STOCK_INSUFFICIENT/);
});
test('Macro exact-tier or rare-only selection excludes common, uncommon, and reserved serials; normal unchanged',async()=>{
 const ranges=Array.from({length:13},(_,i)=>{const release='R'+i,prefix='STREET-PHARAOHS-'+release;return {release_code:release,character_code:'C'+i,rarity_tier:i===0?'Common':i===1?'Uncommon':i===2?'Legendary':'Rare',serial_prefix:prefix,first_serial:prefix+'-000000001',last_serial:prefix+'-000000005',on_hand_units:i===2?4:5};});
 const db={query:async(sql,args)=>{if(sql.includes('OPENING_BALANCE'))return {rows:ranges};assert.match(sql,/ARENA_ROOM_RESERVED/);return {rows:args[0]==='R2'?[{card_serial_id:'STREET-PHARAOHS-R2-000000001'}]:[]};}};
 assert.equal((await selectAvailableCollection1Candidate({db,selection:'normal',random:()=>0})).rarityTier,'Common');
 assert.equal((await selectAvailableCollection1Candidate({db,selection:'common',random:()=>0})).rarityTier,'Common');
 assert.equal((await selectAvailableCollection1Candidate({db,selection:'rare_and_above',random:()=>0})).rarityTier,'Legendary');
 assert.equal((await selectAvailableCollection1Candidate({db,selection:'tier',rarityTier:'Legendary',random:()=>0})).cardSerialId,'STREET-PHARAOHS-R2-000000002');
 await assert.rejects(selectAvailableCollection1Candidate({db,selection:'tier',rarityTier:'Common'}),/MODE_INVALID/);
 await assert.rejects(selectAvailableCollection1Candidate({db,selection:'tier',rarityTier:'Ultimate'}),/STOCK_EXHAUSTED/);
});
test('all admin operations reject the wrong database before any mutation',async()=>{
 for(const run of [db=>runArenaRoomReservation(db,{roomId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'}),db=>dryRunArenaRoomReservation(db),db=>installArenaRoomReservationControls(db,{} )]){
  const calls=[];const db={query:async sql=>{calls.push(sql);return {rows:[{name:'wrong'}]};}};
  await assert.rejects(run(db),/NFT_DB_MISMATCH/);assert.deepEqual(calls,['BEGIN','SELECT current_database() AS name','ROLLBACK']);
 }
});
