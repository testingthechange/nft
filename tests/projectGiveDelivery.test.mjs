import test from 'node:test';
import assert from 'node:assert/strict';
import {runProjectGiveClaim,runReservedPaidClaim} from '../server/arenaPairedJournalWriter.mjs';
import {readGiftEdition} from '../server/projectGiveDelivery.mjs';
const roomId='f5f046fe-8903-4549-8930-ce1543032c37',reservationId='01234567-1234-4234-8234-123456789abc';
const payment={roomId,reservationId,albumId:'ALBUM-BETA-share_899098',ownerRef:'user_Test',verified:true,copyNumber:51,kind:'free_acceptance',amountCents:0,paymentIntent:null,transactionRef:'GIVEAWAY-'+reservationId,sessionId:'cs_test_Gift',acceptedAt:'2026-12-20T12:00:00Z'};
const registration={registrationId:'42',registrationVerified:true,ownershipVerified:true,paymentRecordMatched:true,registeredOwnerId:payment.ownerRef,albumId:payment.albumId,copyNumber:'COPY-BETA-51',pricePaidCents:0,orderNumber:payment.sessionId,purchaseTransactionId:payment.transactionRef,microEdition:{editionId:5,arenaReservedClaimId:reservationId}};
const db={query:async q=>{
 let row;
 if(q.includes('current_database'))row={name:'ajine_nft_postgres'};
 else if(q.includes('Arena_Rooms'))row={id:roomId,distribution_type:'giveaway',price_cents:0,reservation_request:{status:'succeeded'},state:'closed'};
 else if(q.includes('arena_reserved_drop_runs'))row={dropped_at:'2026-12-20T11:00:00Z'};
 else if(q.includes('arena_reserved_room_terms'))row={album_edition:5,distribution_type:'giveaway',price_cents:0,drop_at:'2026-12-20T12:30:00Z',claim_deadline:'2026-12-20T13:00:00Z'};
 else if(q.includes('arena_reserved_giveaway_checkout'))row={verified_at:payment.acceptedAt,expires_at:Date.parse('2026-12-20T12:59:00Z')/1000,registration_id:'42',issued_at:payment.acceptedAt,room_id:roomId,album_id:payment.albumId,owner_ref:payment.ownerRef,copy_number:51,price_cents:0,stripe_session_id:payment.sessionId};
 else if(q.includes('arena_paired_reservations'))row={id:reservationId,owner_ref:payment.ownerRef,copy_number:51,album_edition:5,state:'issued',rarity_tier:'Common'};
 else if(q.includes('clock_timestamp'))row={now:new Date()};
 if(/^(INSERT|UPDATE|DELETE)/.test(q))throw Error('unexpected write');
 return {rows:row?[row]:[]};
}};
test('already-issued gift replays without another journal entry',async()=>{
 const result=await runProjectGiveClaim(db,{payment,registration});
 assert.equal(result.replayed,true);
 assert.equal(result.mintAuthorized,false);
 await assert.rejects(runProjectGiveClaim(db,{payment,registration:{...registration,registrationId:'41'}}),/REPLAY_CONFLICT/);
});
test('gift does not qualify as a paid order or transfer to another owner',async()=>{
 await assert.rejects(runReservedPaidClaim(db,{payment,registration}),/PROOF_REQUIRED/);
 await assert.rejects(runProjectGiveClaim(db,{payment,registration:{...registration,registeredOwnerId:'user_Other'}}),/PROOF_REQUIRED/);
 await assert.rejects(runProjectGiveClaim(db,{payment:{...payment,amountCents:1},registration}),/GIFT_PROOF_REQUIRED/);
});
test('missing awarded edition fails closed',async()=>{
 await assert.rejects(readGiftEdition({query:async()=>({rows:[]})},payment),/GIFT_EDITION_CONFLICT/);
});
