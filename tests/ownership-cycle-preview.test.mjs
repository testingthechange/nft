import test from 'node:test';
import assert from 'node:assert/strict';
import {previewOwnershipCycle} from '../scripts/preview-ownership-cycle.mjs';

const bid='55b5c073-7cb7-4e9d-874c-64b27802bdd8';
function database(pending,confirmed){
 const calls=[];
 const dbRunner=async callback=>callback({query:async(sql)=>{
  calls.push(sql);
  if(sql==='BEGIN READ ONLY'||sql==='ROLLBACK')return {rows:[]};
  if(sql.includes('count(*)'))return {rows:[{total:pending}]};
  if(sql.includes("status='confirmed'"))return {rows:confirmed.map(bid_id=>({bid_id}))};
  throw Error('UNEXPECTED_QUERY');
 }});
 return {dbRunner,calls};
}
test('previews pending transfers without submitting transactions',async()=>{
 const db=database(2,[]);
 const result=await previewOwnershipCycle({dbRunner:db.dbRunner});
 assert.equal(result.pendingPolygonTransfers,2);
 assert.equal(result.transactionsSubmitted,0);
 assert.equal(result.ownershipWrites,0);
 assert.equal(result.signerLoaded,false);
 assert.equal(db.calls[0],'BEGIN READ ONLY');
 assert.equal(db.calls.at(-1),'ROLLBACK');
});
test('reports confirmed owner already synced',async()=>{
 const db=database(0,[bid]);
 const result=await previewOwnershipCycle({dbRunner:db.dbRunner,preflight:async()=>({ok:true,polygonVerified:true,directusOwnerState:'already_updated'})});
 assert.equal(result.alreadySynchronized,1);
 assert.equal(result.confirmedAwaitingDirectus,0);
});
test('reports unsynchronized directus owner without writing',async()=>{
 const db=database(0,[bid]);
 const result=await previewOwnershipCycle({dbRunner:db.dbRunner,preflight:async()=>({ok:true,polygonVerified:true,directusOwnerState:'ready'})});
 assert.equal(result.confirmedAwaitingDirectus,1);
 assert.equal(result.readOnly,true);
});
test('unverified chain fails closed',async()=>{
 const db=database(0,[bid]);
 await assert.rejects(()=>previewOwnershipCycle({dbRunner:db.dbRunner,preflight:async()=>({ok:true,polygonVerified:false,directusOwnerState:'ready'})}),/PREVIEW_CHAIN_UNVERIFIED/);
});
