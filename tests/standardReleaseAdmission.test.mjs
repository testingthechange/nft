import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readStandardRegistrationEligibility,standardRegistrationEligibility,arenaStandardRegistrationEligibility,readStandardMintCandidates} from '../server/standardReleaseAdmission.mjs';

test('ordinary Standard exact registration never reads any Arena table',async()=>{
 let calls=0;
 const db={query:async(sql,args)=>{
  calls++;assert.deepEqual(args,['51','share_123','pub_test']);
  assert.match(sql,/r\.arena_slot_number=0/);
  assert.match(sql,/publishId.*=\$3/);
  assert.doesNotMatch(sql,/ajine_album_arena_/);
  return {rows:[{id:51,release_type:'standard'}]};
 }};
 assert.equal(await readStandardRegistrationEligibility(db,{shareId:'share_123',registrationId:'51',manifestId:'pub_test'}),true);
 assert.equal(calls,1);
 assert.equal(await readStandardRegistrationEligibility(db,{shareId:'bad',registrationId:'51'}),false);
 assert.doesNotMatch(standardRegistrationEligibility,/ajine_album_arena_/);
});
test('Arena Standard is admitted by the closed room, same sealed Edition and public range before drop',async()=>{
 let calls=0;
 const db={query:async(sql,args)=>{
  calls++;
  assert.deepEqual(args,['51','share_123','pub_test']);
  if(calls===1)return {rows:[{id:51,release_type:'arena'}]};
  assert.match(sql,/r\.arena_slot_number=0/);
  assert.match(sql,/m\.release_type='arena'/);
  assert.match(sql,/m\.manifest_id=l\.manifest_id/);
  assert.match(sql,/l\.closed=true AND l\.closed_at IS NOT NULL AND l\.closed_at<=r\.registered_at/);
  assert.match(sql,/l\.capacity=l\.ceiling/);
  assert.match(sql,/r\.micro_edition_snapshot=l\.micro_edition_snapshot/);
  assert.match(sql,/r\.copy_number::numeric>=\(l\.micro_edition_snapshot->>'firstCopy'\)::numeric\+l\.ceiling/);
  assert.match(sql,/r\.copy_number::numeric<=\(l\.micro_edition_snapshot->>'lastCopy'\)::numeric/);
  assert.doesNotMatch(sql,/gathering_inspected_at|reservations_frozen_at|arena_purchase_order|drop_allocations/);
  return {rows:[{id:51}]};
 }};
 assert.equal(await readStandardRegistrationEligibility(db,{shareId:'share_123',registrationId:'51',manifestId:'pub_test'}),true);
 assert.equal(calls,2);
});
test('missing identity, unpaid/slot-filtered result, unknown mode and unqualified Arena all hold',async()=>{
 for(const response of [[],[{id:1,release_type:'unknown'}]]){
  const db={query:async()=>({rows:response})};
  assert.equal(await readStandardRegistrationEligibility(db,{registrationId:'51'}),false);
 }
 let calls=0;
 const db={query:async()=>({rows:++calls===1?[{id:51,release_type:'arena'}]:[]})};
 assert.equal(await readStandardRegistrationEligibility(db,{registrationId:'51'}),false);
 assert.equal(await readStandardRegistrationEligibility(db,{registrationId:'bad'}),false);
 assert.doesNotMatch(arenaStandardRegistrationEligibility,/drop_allocations|arena_purchase_order|reservations_frozen_at/);
});
test('Arena read failure does not suppress an already read ordinary Standard candidate',async()=>{
 let calls=0;
 const db={query:async(sql,args)=>{
  calls++;assert.deepEqual(args,['33']);
  if(calls===1){assert.doesNotMatch(sql,/ajine_album_arena_/);return {rows:[{id:'39',edition_v2:true}]};}
  assert.match(sql,/ajine_album_arena_ledger/);
  throw Object.assign(Error('permission denied'),{code:'42501'});
 }};
 assert.deepEqual(await readStandardMintCandidates(db,'33'),{rows:[{id:'39',edition_v2:true}],arenaError:'42501'});
});
test('both candidate modes preserve registration order and the existing worker and preflight use independent admission',async()=>{
 let calls=0;
 const db={query:async()=>({rows:++calls===1?[{id:'40'}]:[{id:'39'},{id:'41'}]})};
 assert.deepEqual((await readStandardMintCandidates(db,'33')).rows.map(r=>r.id),['39','40','41']);
 const worker=readFileSync(new URL('../server/albumStandardMintWorker.mjs',import.meta.url),'utf8');
 const preflight=readFileSync(new URL('../server/albumStandardMintPreflight.mjs',import.meta.url),'utf8');
 assert.match(worker,/readStandardMintCandidates\(source,/);
 assert.match(worker,/ARENA_STANDARD_ADMISSION_HELD/);
 assert.match(preflight,/readStandardRegistrationEligibility\(db,\{registrationId:id\}\)/);
});
