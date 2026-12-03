import test from 'node:test';
import assert from 'node:assert/strict';
import {preflightDirectusOwnership} from '../scripts/preflight-directus-transfer.mjs';

const bid='55b5c073-7cb7-4e9d-874c-64b27802bdd8';
const q={registration_id:'25',album_id:'ALBUM-BETA-share_475784',copy_number:'COPY-BETA-25',
 seller_id:'AJINE-CUSTOMER-seller',buyer_id:'AJINE-CUSTOMER-buyer',status:'confirmed',
 transaction_hash:'0xfef71859290daa870fc3489c0d471148bcfa3c3ea9c6427f27f7b9436fa66a23',
 confirmed_at:'2026-12-03T14:47:22Z',released_at:'2026-12-03T14:21:06Z',bid_status:'accepted'};
const base={
 env:{AJINE_DIRECTUS_TOKEN:'test-only'},
 dbRunner:async cb=>cb({query:async()=>({rows:[q]})}),
 inspect:async()=>({chain:'verified',status:'confirmed',transactionHash:q.transaction_hash}),
 resolveOwner:async id=>id===q.seller_id?'user_seller':'user_buyer'
};
test('requires valid bid identifier',async()=>{
 await assert.rejects(()=>preflightDirectusOwnership('wrong',base),/INVALID_BID_ID/);
});
test('refuses unconfirmed transfer',async()=>{
 await assert.rejects(()=>preflightDirectusOwnership(bid,{...base,dbRunner:async cb=>cb({query:async()=>({rows:[{...q,status:'pending'}]})})}),/TRANSFER_NOT_CONFIRMED/);
});
test('refuses absent blockchain receipt',async()=>{
 await assert.rejects(()=>preflightDirectusOwnership(bid,{...base,inspect:async()=>({chain:'receipt_not_found'})}),/CHAIN_NOT_VERIFIED/);
});
test('read-only preflight validates Directus seller owner',async()=>{
 let requests=0;
 const r=await preflightDirectusOwnership(bid,{...base,request:async (url,options)=>{
  requests++;assert.equal(options.method,undefined);assert.ok(url.includes('/items/Abum_Registration'));
  return {ok:true,json:async()=>({data:[{registration_id:'25',album_id:q.album_id,album_copy_number:q.copy_number,registered_owner_id:'user_seller'}]})};
 }});
 assert.equal(requests,1);assert.equal(r.directusOwnerState,'ready');assert.equal(r.mayWrite,false);
});
test('detects stale Directus owner',async()=>{
 await assert.rejects(()=>preflightDirectusOwnership(bid,{...base,request:async()=>({
  ok:true,json:async()=>({data:[{registration_id:'25',album_id:q.album_id,album_copy_number:q.copy_number,registered_owner_id:'user_other'}]})
 })}),/DIRECTUS_OWNER_CONFLICT/);
});
