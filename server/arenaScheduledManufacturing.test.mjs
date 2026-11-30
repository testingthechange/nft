import test from "node:test";
import assert from "node:assert/strict";
import {scheduledDue} from "./arenaScheduledManufacturing.mjs";
const campaign={status:"published",edition_locked:false,drop_execution_id:null,drop_execution_status:null,release_mode:"scheduled",release_at:"2026-11-30T20:55:00Z"};
const due=Date.parse(campaign.release_at);
test("scheduled execution is due only at or after release instant",()=>{
 assert.equal(scheduledDue(campaign,due-1),false);
 assert.equal(scheduledDue(campaign,due),true);
});
test("manual and already-executed campaigns never auto-execute",()=>{
 assert.equal(scheduledDue({...campaign,release_mode:"manual"},due+1),false);
 assert.equal(scheduledDue({...campaign,drop_execution_status:"sandbox_manufactured"},due+1),false);
 assert.equal(scheduledDue({...campaign,drop_execution_id:"abc"},due+1),false);
 assert.equal(scheduledDue({...campaign,edition_locked:true},due+1),false);
});
test("missing timestamp does not manufacture",()=>assert.equal(scheduledDue({...campaign,release_at:null},due+1),false));
