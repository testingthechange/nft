import test from "node:test";
import assert from "node:assert/strict";
import {albumArenaClosurePolicy as close} from "../server/albumArenaClosurePolicy.mjs";
const p={type:"album_arena.sold_out.v1",albumId:"ALBUM-BETA-share_123",manifestId:"pub_test",soldOut:true,paidCount:5,finalCeiling:5};
const c={album_id:p.albumId,manifest_id:p.manifestId,status:"published",campaign_ceiling:5,current_pool_size:5,first_copy_number:1,last_copy_number:5,edition_locked:false,expansion_enabled:true};
test("sold out locks range",()=>assert.deepEqual(close(p,c).patch,{edition_locked:true,expansion_enabled:false,last_copy_number:5}));
test("unpaid or wrong type held",()=>{for(const x of [{paidCount:4},{soldOut:false},{type:"jingle"}])assert.equal(close({...p,...x},c).accepted,false);});
test("wrong campaign or ceiling held",()=>{for(const x of [{manifest_id:"other"},{campaign_ceiling:6},{current_pool_size:4},{status:"draft"}])assert.equal(close(p,{...c,...x}).accepted,false);});
test("exact locked replay is idempotent",()=>assert.deepEqual(close(p,{...c,edition_locked:true,expansion_enabled:false}),{accepted:true,alreadyLocked:true,patch:null}));
test("conflicting locked range held",()=>assert.equal(close(p,{...c,edition_locked:true,last_copy_number:4}).accepted,false));

test('later Edition range locks its actual last copy, not the room count',()=>assert.deepEqual(close(p,{...c,first_copy_number:20001,last_copy_number:20005}).patch,{edition_locked:true,expansion_enabled:false,last_copy_number:20005}));
