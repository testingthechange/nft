import test from "node:test";
import assert from "node:assert/strict";
import {allocateArenaDrop} from "./arenaRandomAllocation.mjs";
const n=500;
const c={id:1,edition_locked:true,final_edition_size:n,current_pool_size:n,campaign_ceiling:n};
const entries=Array.from({length:n},(_,i)=>({slot:i+1,jingleId:"AJINE-JINGLE-"+(i+1).toString(16).toUpperCase().padStart(64,"0"),ownerId:"test-owner",orderId:"test-order",paidAt:"2026-11-30T00:00:00Z"}));
const d={campaignId:1,currentPoolSize:n,paid:n,reserved:0,entries};
test("one unique serial per paid slot; provenance preserved",()=>{
 const a=allocateArenaDrop(c,d);
 assert.equal(a.allocations.length,n);
 assert.deepEqual(a.allocations.map(e=>e.serialNumber).sort((a,b)=>a-b),entries.map(e=>e.slot));
 for(let i=0;i<n;i++){const {serialNumber,...entry}=a.allocations[i];assert.deepEqual(entry,entries[i]);}
});
test("unlocked or partial edition rejected",()=>{
 assert.throws(()=>allocateArenaDrop({...c,edition_locked:false},d));
 assert.throws(()=>allocateArenaDrop(c,{...d,paid:3,entries:entries.slice(0,3)}));
});
test("outstanding reservations and wrong campaign rejected",()=>{
 assert.throws(()=>allocateArenaDrop(c,{...d,reserved:1}));
 assert.throws(()=>allocateArenaDrop(c,{...d,campaignId:2}));
});
test("duplicate slot or Jingle rejected",()=>{
 assert.throws(()=>allocateArenaDrop(c,{...d,entries:[entries[0],...entries.slice(0,-1)]}));
 assert.throws(()=>allocateArenaDrop(c,{...d,entries:[{...entries[0],jingleId:entries[1].jingleId},...entries.slice(1)]}));
});
