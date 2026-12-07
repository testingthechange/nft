import test from "node:test";
import assert from "node:assert/strict";
import {readAlbumArenaSchedule} from "../server/albumArenaScheduleRead.mjs";
const c={id:10,album_id:"ALBUM-BETA-share_123",manifest_id:"pub_test",status:"published",schedule_hold:false,edition_locked:false,release_mode:"scheduled",opens_at:"2027-01-01T00:00:00Z",album_release_at:"2027-01-02T00:00:00Z",release_at:"2027-01-03T00:00:00Z"};
const mock=(rows)=>async (url,options)=>{
 assert.equal(new URL(url).searchParams.get("filter[album_id][_eq]"),c.album_id);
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
 assert.deepEqual((await read({...c,...terms})).purchaseTerms,{priceCents:5000,currency:"usd",capacity:500,ceiling:500,firstCopyNumber:1,lastCopyNumber:500});
 assert.equal((await read({...c,...terms,last_copy_number:499})).purchaseTerms,null);
 assert.equal((await read(c)).purchaseTerms,null);
});
