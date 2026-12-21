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

test('reservation, expiration and re-reservation preserve append-only history and availability',()=>{
 const base='arena-room:12345678-1234-1234-1234-123456789abc:aaaaaaaa-aaaa-aaaa-aaaa-000000000001';
 const entry=(action,event_type,recorded_at,ref=base)=>({album_edition:2,copy_number:52,event_ref:ref+':'+action+':micro',event_type,recorded_at});
 const reserve=entry('reserve','arena_room_reserved','2027-01-01T00:00:00Z');
 const release=entry('release','arena_room_released','2027-01-02T00:00:00Z');
 const reservedInventory={...inventory,reserved_copies:1,available_copies:19948};
 const held=reconcileMicroEdition({...input,inventory:reservedInventory,copyLog:[...copyLog,reserve]});
 assert.equal(held.reservedRegular,1);assert.equal(held.preview.copyNumbers[0],53);
 const returned=reconcileMicroEdition({...input,copyLog:[...copyLog,reserve,release]});
 assert.equal(returned.preview.copyNumbers[0],52);
 const claim=entry('claim','arena_room_claimed','2027-01-01T12:00:00Z');
 const claimed=reconcileMicroEdition({...input,inventory:{...inventory,issued_copies:52,available_copies:19948},copyLog:[...copyLog,reserve,claim]});
 assert.equal(claimed.issuedRegular,27);assert.equal(claimed.preview.copyNumbers[0],53);
 assert.throws(()=>reconcileMicroEdition({...input,copyLog:[...copyLog,reserve,claim,release]}),/INVALID_TRANSITION/);
 assert.throws(()=>reconcileMicroEdition({...input,copyLog:[...copyLog,release]}),/INVALID_TRANSITION/);
});

test('declared 2,500-copy edition obtains a bounded rarity map and ten eligible common copies',()=>{
 const edition={id:3,edition_number:1,edition_quantity:2500,first_copy_number:1,last_copy_number:2500};
 const inventory={album_edition:3,edition_quantity:2500,available_copies:2500,issued_copies:0,reserved_copies:0,held_copies:0};
 const rare=recognizedEditionOneCopies(edition);
 assert.equal(rare.at(-1).copyNumber,2500);
 assert.ok(rare.at(-1).groups.includes('Final Edition Copy'));
 assert.ok(rare.every(x=>x.copyNumber<=2500));
 const p=reconcileMicroEdition({edition,inventory,copyLog:[],previewQuantity:10});
 assert.equal(p.editionQuantity,2500);
 assert.equal(p.regularAvailable+p.recognizedAvailable,2500);
 assert.equal(p.preview.copyNumbers.length,10);
 assert.ok(p.preview.copyNumbers.every(x=>x<=2500&&!rare.some(r=>r.copyNumber===x)));
 assert.equal(p.inventoryChanged,false);
 assert.throws(()=>recognizedEditionOneCopies({...edition,last_copy_number:2501}),/UNSUPPORTED_EDITION/);
 const unusual=recognizedEditionOneCopies({...edition,edition_quantity:263,last_copy_number:263});
 assert.ok(unusual.at(-1).groups.includes('Final Edition Copy'));
});
