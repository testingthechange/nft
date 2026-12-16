import test from "node:test";
import assert from "node:assert/strict";
import {publicAlbumCopyPolicy as policy} from "../server/albumArenaPublicCopyPolicy.mjs";
const id={albumId:"ALBUM-BETA-share_123",manifestId:"pub_test"};
const campaign={album_id:id.albumId,manifest_id:id.manifestId,edition_locked:true,expansion_enabled:false,first_copy_number:1,last_copy_number:550,campaign_ceiling:550};
test("standard album starts at one",()=>{assert.equal(policy({...id,arenaEnabled:false,campaign:null}).firstPublicCopy,1);});
test("Arena starts after final locked range matching the final ceiling",()=>{for(const last of [350,500,550,1000])assert.equal(policy({...id,arenaEnabled:true,campaign:{...campaign,last_copy_number:last,campaign_ceiling:last}}).firstPublicCopy,last+1);});
test("unverified and unlocked states are held",()=>{for(const c of [null,{...campaign,edition_locked:false},{...campaign,expansion_enabled:true},{...campaign,last_copy_number:0}])assert.equal(policy({...id,arenaEnabled:true,campaign:c}).allowed,false);assert.equal(policy({...id,arenaEnabled:false,campaign}).allowed,false);assert.equal(policy({...id,campaign:null}).allowed,false);});

test("ceiling mismatch or missing ceiling blocks public allocation",()=>{for(const ceiling of [undefined,500,1000,550.5])assert.equal(policy({...id,arenaEnabled:true,campaign:{...campaign,campaign_ceiling:ceiling}}).reason,"ARENA_CEILING_MISMATCH");});

test('public starts after the actual reserved range in a later Edition',()=>assert.equal(policy({...id,arenaEnabled:true,campaign:{...campaign,first_copy_number:20001,last_copy_number:20550}}).firstPublicCopy,20551));
