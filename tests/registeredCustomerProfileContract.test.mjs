import test from 'node:test';
import assert from 'node:assert/strict';
import {validateConfirmedRegistrationJson} from '../server/confirmedRegistrationContract.mjs';
import {buildNftGatheringBoard} from '../server/nftGatheringBoard.mjs';
const base={schema_version:1,event_type:'album.registration.confirmed',registration_id:'123',
 album_id:'share_475784',album_copy_number:'7',registered_owner_id:'user_abc123',
 purchase_transaction_id:'pi_123',registration_date:'2026-11-30T12:00:00.000Z',
 customer:{clerk_user_id:'user_abc123',clerk_issuer:'https://verified.clerk.accounts.dev'}};
test('previous registered customers remain accepted without email/name',()=>{
 const parsed=validateConfirmedRegistrationJson(base);
 assert.equal(parsed.ok,true);
 assert.equal(parsed.record.customer.registered_email,undefined);
 const board=buildNftGatheringBoard({verifiedRegistration:{verified:true,record:parsed.record}});
 assert.equal(board.groups.customer.clerkUserId.status,'ready');
 assert.equal(board.groups.customer.registeredEmail.status,'not_connected');
});
test('paired registered profile passes from verified registration into Gathering Board',()=>{
 const body={...base,customer:{...base.customer,registered_email:'buyer@example.com',registered_name:'Sample Customer'}};
 const parsed=validateConfirmedRegistrationJson(body);
 assert.equal(parsed.ok,true);
 const board=buildNftGatheringBoard({verifiedRegistration:{verified:true,record:parsed.record}});
 assert.equal(board.groups.customer.registeredEmail.value,'buyer@example.com');
 assert.equal(board.groups.customer.registeredName.value,'Sample Customer');
});
test('unpaired and invalid profile fields fail closed',()=>{
 for(const customer of [
  {...base.customer,registered_name:'Sample Customer'},
  {...base.customer,registered_email:'buyer@example.com'},
  {...base.customer,registered_email:'other@example.com',registered_name:'S'},
  {...base.customer,registered_email:'Buyer@Example.com',registered_name:'Sample Customer'}
 ]) assert.equal(validateConfirmedRegistrationJson({...base,customer}).ok,false);
});
