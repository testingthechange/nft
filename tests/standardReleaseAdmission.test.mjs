import test from 'node:test';
import assert from 'node:assert/strict';
import {readStandardRegistrationEligibility,standardRegistrationEligibility} from '../server/standardReleaseAdmission.mjs';
test('existing Standard and closed Arena Standard use exact registered slot-zero copy; presale excluded',async()=>{
 const db={query:async(sql,args)=>{
  assert.deepEqual(args,['share_123','51','pub_test']);
  assert.match(sql,/r\.arena_slot_number=0/);
  assert.match(sql,/release_type[\s\S]*='standard'/);
  assert.match(sql,/m\.release_type='arena'/);
  assert.match(sql,/gathering_inspected_at IS NOT NULL/);
  assert.match(sql,/r\.copy_number::bigint>\(l\.arena_purchase_order/);
  assert.match(sql,/publishId.*=\$3/);
  return {rows:[{id:51}]};
 }};
 assert.equal(await readStandardRegistrationEligibility(db,{shareId:'share_123',registrationId:'51',manifestId:'pub_test'}),true);
 assert.equal(await readStandardRegistrationEligibility(db,{shareId:'bad',registrationId:'51'}),false);
 assert.match(standardRegistrationEligibility,/l\.capacity=l\.ceiling/);
});
