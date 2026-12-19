import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileMicroEdition,recognizedEditionOneCopies} from '../server/microEditionReconciliation.mjs';
const edition={id:2,edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000};
const inventory={album_edition:2,edition_quantity:20000,available_copies:19949,issued_copies:51,reserved_copies:0,held_copies:0};
const copyLog=Array.from({length:51},(_,i)=>({album_edition:2,copy_number:i+1,event_type:i===50?'standard_issued':'arena_issued'}));
const input={edition,inventory,copyLog};
test('recognized list matches published Cereal numbers and deduplicates overlaps',()=>{
 const rows=recognizedEditionOneCopies();
 assert.equal(rows.length,1605);
 assert.equal(new Set(rows.map(r=>r.copyNumber)).size,1605);
 assert.ok(rows.find(r=>r.copyNumber===20000).groups.includes('Final Edition Copy'));
});
test('reconciles existing Arena 1 snapshot and previews 200 common copies',()=>{
 const p=reconcileMicroEdition(input);
 assert.equal(p.issuedRecognized,25);
 assert.equal(p.issuedRegular,26);
 assert.equal(p.recognizedAvailable,1580);
 assert.equal(p.regularAvailable,18369);
 assert.equal(p.availableTotal,19949);
 assert.equal(p.preview.copyNumbers.length,200);
 assert.equal(p.preview.copyNumbers[0],52);
 assert.equal(p.preview.copyNumbers.at(-1),291);
 const rare=new Set(recognizedEditionOneCopies().map(x=>x.copyNumber));
 assert.ok(p.preview.copyNumbers.every(n=>n>51&&!rare.has(n)));
 assert.equal(p.reservationAuthorized,false);
 assert.equal(p.inventoryChanged,false);
});
test('supports future exact rare previews without changing inventory',()=>{
 const p=reconcileMicroEdition({...input,previewQuantity:2,selection:{mode:'rare_exact',copyNumbers:[121,777]}});
 assert.deepEqual(p.preview.copyNumbers,[121,777]);
 assert.throws(()=>reconcileMicroEdition({...input,previewQuantity:1,selection:{mode:'rare_exact',copyNumbers:[25]}}),/RARE_UNAVAILABLE/);
});
test('fails closed on missing duplicate cross-edition or unknown events and unexplained holds',()=>{
 for(const logs of [copyLog.slice(1),[...copyLog.slice(1),copyLog[1]],[...copyLog.slice(1),{...copyLog[0],album_edition:1}],[...copyLog.slice(1),{...copyLog[0],event_type:'unknown'}]])assert.throws(()=>reconcileMicroEdition({...input,copyLog:logs}));
 assert.throws(()=>reconcileMicroEdition({...input,inventory:{...inventory,held_copies:1,available_copies:19948}}));
 assert.throws(()=>reconcileMicroEdition({...input,edition:{...edition,edition_number:2}}));
});
