import test from 'node:test';
import assert from 'node:assert/strict';
import {planArenaStandardCopy,planArenaStandardCheckoutEvent,dryRunArenaStandardAuthority} from '../server/arenaStandardCheckoutAuthority.mjs';
import {reconcileMicroEdition} from '../server/microEditionReconciliation.mjs';
const edition={id:2,edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000,release_type:'arena',status:'published'};
const inventory={album_edition:2,edition_quantity:20000,available_copies:19949,issued_copies:51,held_copies:0,reserved_copies:0};
const copyLog=Array.from({length:51},(_,i)=>({album_edition:2,copy_number:i+1,event_type:'arena_issued'}));
const roomRef='arena-room:12345678-1234-1234-1234-123456789abc:aaaaaaaa-aaaa-aaaa-aaaa-000000000001';
const checkoutRef='arena-standard:bbbbbbbb-bbbb-bbbb-bbbb-000000000001';
const event=(n,ref,action,type,date)=>({album_edition:2,copy_number:n,event_ref:ref+':'+action+':micro',event_type:type,recorded_at:date});
const reserve=event(52,roomRef,'reserve','arena_room_reserved','2027-01-01T00:00:00Z');
const hold=event(53,checkoutRef,'hold','arena_standard_held','2027-01-01T00:00:01Z');
const release=event(53,checkoutRef,'release','arena_standard_released','2027-01-01T00:00:02Z');
test('Arena Standard skips room reserves and other checkout holds; expired copy can be reused',()=>{
 assert.equal(planArenaStandardCopy({edition,inventory,copyLog}),52);
 const active={...inventory,available_copies:19947,reserved_copies:1,held_copies:1};
 assert.equal(planArenaStandardCopy({edition,inventory:active,copyLog:[...copyLog,reserve,hold]}),54);
 const released={...active,available_copies:19948,held_copies:0};
 assert.equal(planArenaStandardCopy({edition,inventory:released,copyLog:[...copyLog,reserve,hold,release]}),53);
 const p=reconcileMicroEdition({edition,inventory:active,copyLog:[...copyLog,reserve,hold],previewQuantity:1});
 assert.equal(p.heldRegular,1);assert.equal(p.reservedRegular,1);assert.equal(p.regularAvailable,18367);
 const issue=event(53,checkoutRef,'issue','arena_standard_issued','2027-01-01T00:00:02Z');
 const issued={...active,held_copies:0,issued_copies:52};
 assert.equal(planArenaStandardCopy({edition,inventory:issued,copyLog:[...copyLog,reserve,hold,issue]}),54);
 assert.throws(()=>planArenaStandardCopy({edition,inventory,copyLog:[...copyLog,reserve,hold,issue,release]}));
});
test('standalone Standard is never enrolled in Arena Standard authority',()=>{
 assert.throws(()=>planArenaStandardCopy({edition:{...edition,release_type:'standard'},inventory,copyLog}),/NOT_SUPPORTED/);
 assert.throws(()=>planArenaStandardCopy({edition:{...edition,status:'draft'},inventory,copyLog}),/NOT_SUPPORTED/);
});
const h={id:'bbbbbbbb-bbbb-bbbb-bbbb-000000000001',album_edition:2,album_id:'ALBUM-BETA-share_930655',copy_number:53,owner_ref:'owner',price_cents:2500,stripe_session_id:'cs_test_123',status:'held'};
const evidence={verified:true,holdId:h.id,albumId:h.album_id,ownerRef:h.owner_ref,sessionId:h.stripe_session_id};
test('paid issuance and expiration require exact bound session and independently verified identity',()=>{
 assert.deepEqual(planArenaStandardCheckoutEvent(h,'hold').postings.map(p=>p.account),['held','available']);
 const paid={...evidence,sessionStatus:'complete',paymentStatus:'paid',amountCents:2500,paymentIntent:'pi_test',registrationId:'101',registrationVerified:true,copyNumber:53};
 assert.deepEqual(planArenaStandardCheckoutEvent(h,'issue',paid).postings.map(p=>p.account),['issued','held']);
 const expired={...evidence,sessionStatus:'expired',paymentStatus:'unpaid'};
 assert.deepEqual(planArenaStandardCheckoutEvent(h,'release',expired).postings.map(p=>p.account),['available','held']);
 for(const p of [{...paid,copyNumber:52},{...paid,ownerRef:'wrong'},{...paid,amountCents:0},{...paid,registrationVerified:false}])assert.throws(()=>planArenaStandardCheckoutEvent(h,'issue',p));
 assert.throws(()=>planArenaStandardCheckoutEvent(h,'release',paid));assert.throws(()=>planArenaStandardCheckoutEvent({...h,stripe_session_id:null},'release',expired));
});
test('wrong database rolls back without any writes',async()=>{
 const calls=[];const db={query:async(sql)=>{calls.push(sql);return {rows:[{name:'wrong'}]};}};
 await assert.rejects(dryRunArenaStandardAuthority(db,{migrationSql:'arena_standard_checkout_holds'}),/NFT_DB_MISMATCH/);
 assert.deepEqual(calls,['BEGIN','SELECT current_database() AS name','ROLLBACK']);
});

test('next recognized copy can be held, released, and issued; shared reconciliation updates rare availability',()=>{
 const log=Array.from({length:54},(_,i)=>({album_edition:2,copy_number:i+1,event_type:'arena_issued'}));
 const initial={...inventory,available_copies:19946,issued_copies:54};
 const start=reconcileMicroEdition({edition,inventory:initial,copyLog:log,previewQuantity:1});
 assert.equal(planArenaStandardCopy({edition,inventory:initial,copyLog:log}),55);
 assert.equal(start.preview.copyNumbers[0],56); // common-only giveaway
 const rareHold=event(55,checkoutRef,'hold','arena_standard_held','2027-01-01T00:00:01Z');
 const held={...initial,available_copies:19945,held_copies:1};
 const pending=reconcileMicroEdition({edition,inventory:held,copyLog:[...log,rareHold],previewQuantity:1});
 assert.equal(pending.heldRecognized,1);
 assert.equal(pending.recognizedAvailable,start.recognizedAvailable-1);
 assert.equal(pending.regularAvailable,start.regularAvailable);
 assert.equal(planArenaStandardCopy({edition,inventory:held,copyLog:[...log,rareHold]}),56);
 const rareRelease=event(55,checkoutRef,'release','arena_standard_released','2027-01-01T00:00:02Z');
 const restored=reconcileMicroEdition({edition,inventory:initial,copyLog:[...log,rareHold,rareRelease],previewQuantity:1});
 assert.equal(restored.recognizedAvailable,start.recognizedAvailable);
 assert.equal(planArenaStandardCopy({edition,inventory:initial,copyLog:[...log,rareHold,rareRelease]}),55);
 const rareIssue=event(55,checkoutRef,'issue','arena_standard_issued','2027-01-01T00:00:02Z');
 const issued={...held,held_copies:0,issued_copies:55};
 const final=reconcileMicroEdition({edition,inventory:issued,copyLog:[...log,rareHold,rareIssue],previewQuantity:1});
 assert.equal(final.issuedRecognized,start.issuedRecognized+1);
 assert.equal(final.recognizedAvailable,start.recognizedAvailable-1);
 assert.equal(final.recognizedTotal,start.recognizedTotal);
 assert.equal(planArenaStandardCopy({edition,inventory:issued,copyLog:[...log,rareHold,rareIssue]}),56);
});
