import {strict as assert} from 'node:assert';
import {submitAuthenticatedMarketplaceBid,validateMarketplaceBidInput} from '../server/marketplaceAuthenticatedBid.mjs';
const id='11111111-1111-4111-8111-111111111111';
assert.deepEqual(validateMarketplaceBidInput({listingId:id,amount:'250.00'}),{listingId:id,bidCents:25000});
for(const amount of ['1e6','-1','0','1.001','abc'])assert.throws(()=>validateMarketplaceBidInput({listingId:id,amount}),/INVALID_BID_INPUT|INVALID_PRICE/);
let databaseCalled=false;
await assert.rejects(()=>submitAuthenticatedMarketplaceBid({identity:{authenticated:true,emailVerified:true,accountId:'AJINE-CUSTOMER-DEMO-001',source:'skin_app_mock'},body:{listingId:id,amount:'250.00'},database:async()=>{databaseCalled=true;}}),/VERIFIED_BUYER_SESSION_REQUIRED/);
assert.equal(databaseCalled,false);
await assert.rejects(()=>submitAuthenticatedMarketplaceBid({identity:{authenticated:false,emailVerified:true,accountId:'real-account-1'},body:{listingId:id,amount:'250.00'},database:async()=>{databaseCalled=true;}}),/VERIFIED_BUYER_SESSION_REQUIRED/);
assert.equal(databaseCalled,false);
const identity={authenticated:true,emailVerified:true,accountId:'real-account-1',source:'verified_server_session'};
const db={
 calls:[],
 async query(sql,values){this.calls.push({sql,values});if(sql.includes('SELECT id,seller_account_id,status'))return {rows:[{id,seller_account_id:'real-seller-account',status:'active'}]};if(sql.includes('INSERT INTO ajine_private.marketplace_offers'))return {rows:[{id:'22222222-2222-4222-8222-222222222222',status:'pending_seller_response'}]};return {rows:[]};}
};
const result=await submitAuthenticatedMarketplaceBid({identity,body:{listingId:id,amount:'250.00'},database:async fn=>fn(db)});
assert.equal(result.notification,'queued');
assert.equal(result.payment,'none');
assert.equal(result.transfer,'none');
assert.ok(db.calls.some(x=>x.sql.includes('marketplace_email_outbox')));
assert.equal(db.calls.at(-1).sql,'COMMIT');
console.log('authenticated marketplace bid admission: PASS');
