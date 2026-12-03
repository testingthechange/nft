import test from 'node:test';
import assert from 'node:assert/strict';
import {retireConfirmedTransferredListing} from '../server/skinMarketplaceLab.mjs';

test('relisting retires only a prior seller listing after a confirmed transfer to the current owner',async()=>{
 const queries=[];
 const db={query:async(sql,values)=>{queries.push({sql,values});return {rows:[{id:'historical-listing'}],rowCount:1};}};
 const result=await retireConfirmedTransferredListing(db,'25','buyer-account');
 assert.equal(result.rowCount,1);
 assert.deepEqual(queries[0].values,['25','buyer-account']);
 assert.match(queries[0].sql,/l\.seller_id<>\$2/);
 assert.match(queries[0].sql,/q\.buyer_id=\$2/);
 assert.match(queries[0].sql,/q\.status='confirmed'/);
 assert.match(queries[0].sql,/q\.confirmed_at IS NOT NULL/);
 assert.match(queries[0].sql,/b\.released_at IS NOT NULL/);
 assert.match(queries[0].sql,/l\.withdrawn_at IS NULL/);
});
