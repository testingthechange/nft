import test from "node:test";
import assert from "node:assert/strict";
import {readAlbumArenaSchedule} from "../server/albumArenaScheduleRead.mjs";
const c={id:10,album_id:"ALBUM-BETA-share_123",manifest_id:"pub_test",status:"published",schedule_hold:false,edition_locked:false,release_mode:"scheduled",opens_at:"2027-01-01T00:00:00Z",album_release_at:"2027-01-02T00:00:00Z",release_at:"2027-01-03T00:00:00Z"};
const edition={id:22,album_campaign:10,edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000,backside_color:"#E5E7EB"};
const snapshot={editionId:22,editionNumber:1,quantity:20000,firstCopy:1,lastCopy:20000,backsideColor:"#E5E7EB"};
const terms={prepaid_price_cents:5000,current_pool_size:500,campaign_ceiling:500,first_copy_number:1,last_copy_number:500};
Object.assign(c,terms);
const mock=(rows,editions=[edition])=>async (url,options)=>{
 const u=new URL(url);
 if(u.pathname==="/items/Edition_Micro"){
  assert.equal(u.searchParams.get("filter[album_campaign][_eq]"),"10");
  assert.equal(options.headers.Authorization,"Bearer secret");
  return {ok:true,json:async()=>({data:editions})};
 }
 assert.equal(u.searchParams.get("filter[album_id][_eq]"),c.album_id);
 assert.equal(options.headers.Authorization,"Bearer secret");
 return {ok:true,json:async()=>({data:rows})};
};
test("read-only schedule with presale open",async()=>{
 const state=await readAlbumArenaSchedule("share_123",{token:"secret",fetcher:mock([c]),now:Date.parse(c.opens_at)});
 assert.equal(state.presaleOpen,true);
 assert.equal(state.publicReleaseAllowed,false);
 assert.equal(state.dropDue,false);
 assert.equal(state.dates.albumReleaseAt,new Date(c.album_release_at).toISOString());
 assert.equal(state.readOnly,true);
});
test("hold blocks every stage and hides dates",async()=>{
 const state=await readAlbumArenaSchedule("share_123",{token:"secret",fetcher:mock([{...c,schedule_hold:true}]),now:Date.parse(c.release_at)});
 assert.deepEqual([state.presaleOpen,state.publicReleaseAllowed,state.dropDue,state.dates],[false,false,false,null]);
});
test("missing campaign, manifest or ambiguous lookup fail closed",async()=>{
 for(const rows of [[],[c,c],[{...c,manifest_id:null}]]){
  await assert.rejects(readAlbumArenaSchedule("share_123",{token:"secret",fetcher:mock(rows)}));
 }
});
test("reject malformed share without request",async()=>{
 await assert.rejects(readAlbumArenaSchedule("../../other",{token:"secret",fetcher:()=>{throw Error("FETCH_CALLED")}}),/INVALID_SHARE/);
});

test("purchase terms are authoritative and invalid terms are withheld",async()=>{
 const terms={prepaid_price_cents:5000,current_pool_size:500,campaign_ceiling:500,first_copy_number:1,last_copy_number:500};
 const read=async row=>readAlbumArenaSchedule("share_123",{token:"secret",fetcher:mock([row]),now:Date.parse(c.opens_at)});
 assert.deepEqual((await read({...c,...terms})).purchaseTerms,{priceCents:5000,currency:"usd",capacity:500,ceiling:500,firstCopyNumber:1,lastCopyNumber:500,microEdition:snapshot});
 assert.equal((await read({...c,...terms,last_copy_number:499})).purchaseTerms,null);
 assert.equal((await read({...c,prepaid_price_cents:null})).purchaseTerms,null);
});

test("missing, overlapping, malformed, wrong album and too-small Editions hold all scheduling",async()=>{
 for(const records of [[],[edition,{...edition,id:23,edition_number:2}],[{...edition,album_campaign:99}],[{...edition,edition_quantity:499,last_copy_number:499}],[{...edition,backside_color:"red"}]]){
  const s=await readAlbumArenaSchedule("share_123",{token:"secret",fetcher:mock([c],records),now:Date.parse(c.release_at)});
  assert.deepEqual([s.presaleOpen,s.publicReleaseAllowed,s.dropDue,s.purchaseTerms,s.dates],[false,false,false,null,null]);
 }
});
test("range must reserve full ceiling, not just current capacity",async()=>{
 const s=await readAlbumArenaSchedule("share_123",{token:"secret",fetcher:mock([{...c,campaign_ceiling:5000}]),now:Date.parse(c.opens_at)});
 assert.equal(s.purchaseTerms,null);
});
test("later nonoverlapping edition uses its own declared absolute copy range",async()=>{
 const e2={...edition,id:23,edition_number:2,first_copy_number:20001,last_copy_number:40000};
 const s=await readAlbumArenaSchedule("share_123",{token:"secret",fetcher:mock([{...c,first_copy_number:20001,last_copy_number:20500}],[edition,e2]),now:Date.parse(c.release_at)});
 assert.equal(s.dropDue,true);
 assert.deepEqual(s.purchaseTerms.microEdition,{...snapshot,editionId:23,editionNumber:2,firstCopy:20001,lastCopy:40000});
});
test("a sold-out locked room still reaches its scheduled drop",async()=>{
 const s=await readAlbumArenaSchedule("share_123",{token:"secret",fetcher:mock([{...c,edition_locked:true}]),now:Date.parse(c.release_at)});
 assert.equal(s.dropDue,true);
});
