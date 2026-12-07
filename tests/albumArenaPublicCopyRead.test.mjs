import test from "node:test";
import assert from "node:assert/strict";
import {readAlbumArenaPublicCopy} from "../server/albumArenaPublicCopyRead.mjs";
const identity={share:"share_123",albumId:"ALBUM-BETA-share_123",manifestId:"pub_test"};
const campaign={album_id:identity.albumId,manifest_id:identity.manifestId,status:"published",opens_at:"2027-01-01T00:00:00Z",album_release_at:"2027-01-02T00:00:00Z",release_at:"2027-01-03T00:00:00Z",schedule_hold:false,edition_locked:true,expansion_enabled:false,release_mode:"manual",first_copy_number:1,last_copy_number:550,campaign_ceiling:550};
const now=Date.parse(campaign.album_release_at);
const read=({enabled=true,rows=[campaign],time=now}={})=>readAlbumArenaPublicCopy(identity.share,{sourceToken:"source",token:"nft",now:time,readManifest:async()=>({album_arena_enabled:enabled,publishId:identity.manifestId,status_:"live",share_id:identity.share}),fetcher:async(url,opts)=>{assert.equal(new URL(url).searchParams.get("filter[album_id][_eq]"),identity.albumId);assert.equal(opts.headers.Authorization,"Bearer nft");return {ok:true,json:async()=>({data:rows})};}});
test("explicit opt-out with absent campaign starts at one",async()=>{const state=await read({enabled:false,rows:[]});assert.deepEqual([state.allowed,state.firstPublicCopy,state.arenaEnabled,state.readOnly],[true,1,false,true]);});
test("locked Arena uses final locked ceiling plus one",async()=>{const state=await read();assert.deepEqual([state.allowed,state.firstPublicCopy,state.arenaEnabled],[true,551,true]);});
test("Arena holds prior to public launch",async()=>{const state=await read({time:now-1});assert.deepEqual([state.allowed,state.firstPublicCopy,state.reason],[false,null,"PUBLIC_RELEASE_NOT_DUE"]);});
test("absent, unlocked, conflicting, or ambiguous campaign fails closed",async()=>{for(const rows of [[],[{...campaign,edition_locked:false}],[{...campaign,expansion_enabled:true}],[{...campaign,manifest_id:"wrong"}],[campaign,campaign]]){if(rows.length===2)await assert.rejects(read({rows}),/CAMPAIGN_UNVERIFIED/);else assert.equal((await read({rows})).allowed,false);}});
test("non-Arena manifest cannot silently override an existing campaign",async()=>{assert.equal((await read({enabled:false})).allowed,false);});
test("unverified manifest selection is rejected",async()=>{await assert.rejects(read({enabled:null}),/SELECTION_UNVERIFIED/);});

test("ceiling mismatch blocks JSON authorization",async()=>{const state=await read({rows:[{...campaign,campaign_ceiling:1000}]});assert.deepEqual([state.allowed,state.firstPublicCopy,state.reason],[false,null,"ARENA_CEILING_MISMATCH"]);});
