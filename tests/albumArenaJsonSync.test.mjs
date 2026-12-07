import test from "node:test";
import assert from "node:assert/strict";
import {projectAlbumArenaManifest} from "../server/albumArenaManifestProjection.mjs";
import {syncEligibleAlbumArenaDrafts} from "../server/albumArenaJsonSync.mjs";
const row={shareId:"share_123",publishId:"pub_123",publishedAt:"2026-12-01T00:00:00Z",status_:"live",albumTitle:"Unreleased Test",artistName:"Artist",manifestUrl:"https://smartb5ajine.onrender.com/api/manifests/share_123",album_arena_enabled:true};
test("source must opt in",()=>assert.throws(()=>projectAlbumArenaManifest({...row,album_arena_enabled:false},{arenaEnabled:true}),/ARENA_NOT_SELECTED/));
test("projection stays draft-only",()=>{const d=projectAlbumArenaManifest(row,{arenaEnabled:true});assert.equal(d.status,"draft");assert.equal(d.initial_pool_size,500);assert.equal(d.prepaid_price_cents,undefined);});
test("scan only forwards eligible opt-in",async()=>{const sent=[];const fetcher=async()=>({ok:true,json:async()=>({data:[{shareId:"share_123",publishId:"pub_123",status_:"live",album_arena_enabled:true}]})});const out=await syncEligibleAlbumArenaDrafts({sourceToken:"test-source",nftToken:"test-nft",fetcher,writeDraft:async(arg)=>{sent.push(arg);return {created:true};}});assert.deepEqual(sent,[{share:"share_123",arenaEnabled:true,manifestId:"pub_123"}]);assert.equal(out.created,1);});
