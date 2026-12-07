import test from 'node:test';
import assert from 'node:assert/strict';
import {projectAlbumReleasePolicy as project} from '../server/albumReleasePolicy.mjs';
const album_id='ALBUM-BETA-share_475784';
test('missing and pending selection block activation',()=>{
 for(const release_type of [undefined,null,'pending']){
 const p=project({album_id,release_type});
 assert.equal(p.activation_blocked,true);
 assert.equal(p.purchase_mode,'blocked');
 }
});
test('standard selection does not require Arena allocation',()=>{
 const p=project({album_id,release_type:'standard'});
 assert.equal(p.purchase_mode,'standard');
 assert.equal(p.requires_arena_schedule,false);
 assert.equal(p.requires_locked_copy_allocation,false);
});
test('Arena selection requires schedule and locked allocation',()=>{
 const p=project({album_id,release_type:'arena'});
 assert.equal(p.purchase_mode,'arena');
 assert.equal(p.requires_arena_schedule,true);
 assert.equal(p.requires_locked_copy_allocation,true);
});
test('invalid profile fails closed',()=>{
 assert.throws(()=>project({album_id,release_type:'unknown'}));
 assert.throws(()=>project({release_type:'standard'}));
});
