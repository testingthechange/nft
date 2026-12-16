import test from 'node:test';
import assert from 'node:assert/strict';
import {albumArenaSchedule as schedule} from '../server/albumArenaSchedulePolicy.mjs';
const c={status:'published',schedule_hold:false,edition_locked:false,release_mode:'scheduled',opens_at:'2027-01-01T00:00:00Z',album_release_at:'2027-01-02T00:00:00Z',release_at:'2027-01-03T00:00:00Z'};
const at=(v,t)=>schedule(v,Date.parse(t));
const closed={presaleOpen:false,publicReleaseAllowed:false,dropDue:false};
test('schedule boundaries',()=>{
 assert.deepEqual(at(c,'2026-12-31T23:59:59Z'),closed);
 assert.deepEqual(at(c,c.opens_at),{...closed,presaleOpen:true});
 assert.deepEqual(at(c,c.album_release_at),{...closed,publicReleaseAllowed:true});
 assert.deepEqual(at(c,c.release_at),{...closed,publicReleaseAllowed:true,dropDue:true});
});
test('hold, draft, missing and invalid dates fail closed',()=>{
 for(const patch of [{schedule_hold:true},{schedule_hold:undefined},{status:'draft'},{album_release_at:null},{release_at:c.opens_at},{opens_at:'2027-01-01T00:00:00'}]) assert.deepEqual(at({...c,...patch},c.release_at),closed);
});
test('manual drop stays manual',()=>assert.equal(at({...c,release_mode:'manual'},c.release_at).dropDue,false));

test('locked sold-out Arena remains eligible for scheduled drop',()=>{assert.equal(at({...c,edition_locked:true},c.release_at).dropDue,true);assert.equal(at({...c,edition_locked:true},c.opens_at).presaleOpen,false);});
