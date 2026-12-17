import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {projectLiveMacro} from "../server/cerealLiveMacroReport.mjs";
const verified=[
 {
  "conversion": -500,
  "invalid_lines": 0,
  "opening": 35455557,
  "opening_equity": 35455557,
  "printed": 47,
  "pulled": 47,
  "rarity_tier": "Common",
  "remaining": 35455010
 },
 {
  "conversion": 0,
  "invalid_lines": 0,
  "opening": 400,
  "opening_equity": 400,
  "printed": 0,
  "pulled": 0,
  "rarity_tier": "Grail",
  "remaining": 400
 },
 {
  "conversion": 5,
  "invalid_lines": 0,
  "opening": 4000,
  "opening_equity": 4000,
  "printed": 0,
  "pulled": 0,
  "rarity_tier": "Legendary",
  "remaining": 4005
 },
 {
  "conversion": 0,
  "invalid_lines": 0,
  "opening": 100000,
  "opening_equity": 100000,
  "printed": 0,
  "pulled": 0,
  "rarity_tier": "Medium Rare",
  "remaining": 100000
 },
 {
  "conversion": 0,
  "invalid_lines": 0,
  "opening": 2,
  "opening_equity": 2,
  "printed": 0,
  "pulled": 0,
  "rarity_tier": "Mega Grail",
  "remaining": 2
 },
 {
  "conversion": 95,
  "invalid_lines": 0,
  "opening": 400000,
  "opening_equity": 400000,
  "printed": 0,
  "pulled": 0,
  "rarity_tier": "Rare",
  "remaining": 400095
 },
 {
  "conversion": 0,
  "invalid_lines": 0,
  "opening": 1,
  "opening_equity": 1,
  "printed": 0,
  "pulled": 0,
  "rarity_tier": "Ultimate",
  "remaining": 1
 },
 {
  "conversion": 0,
  "invalid_lines": 0,
  "opening": 40,
  "opening_equity": 40,
  "printed": 0,
  "pulled": 0,
  "rarity_tier": "Ultra Grail",
  "remaining": 40
 },
 {
  "conversion": 0,
  "invalid_lines": 0,
  "opening": 40000,
  "opening_equity": 40000,
  "printed": 1,
  "pulled": 1,
  "rarity_tier": "Ultra Rare",
  "remaining": 39999
 },
 {
  "conversion": 400,
  "invalid_lines": 0,
  "opening": 4000000,
  "opening_equity": 4000000,
  "printed": 6,
  "pulled": 6,
  "rarity_tier": "Uncommon",
  "remaining": 4000394
 }
];

test("read-only live ledger matches 54 prints and 500-card serial dilution",()=>{
 const report=projectLiveMacro(verified,40000000);
 assert.equal(report.pulled,54);
 assert.equal(report.available,39999946);
 assert.deepEqual(report.tiers.find(t=>t.rarity==="Common"),{rarity:"Common",supply:35455057,pulled:47,remaining:35455010});
 assert.deepEqual(report.tiers.find(t=>t.rarity==="Ultra Rare"),{rarity:"Ultra Rare",supply:40000,pulled:1,remaining:39999});
 assert.deepEqual(report.tiers.find(t=>t.rarity==="Uncommon"),{rarity:"Uncommon",supply:4000400,pulled:6,remaining:4000394});
});
test("additional confirmed print updates the live report without a manual edit",()=>{
 const next=verified.map(t=>t.rarity_tier==="Legendary"?{...t,pulled:1,printed:1,remaining:t.remaining-1}:t);
 const report=projectLiveMacro(next,40000000);
 assert.equal(report.pulled,55);
 assert.equal(report.available,39999945);
});
test("effective replacement rarity is counted, not the original Common rarity",()=>{
 const next=verified.map(t=>t.rarity_tier==="Rare"?{...t,pulled:1,printed:1,remaining:t.remaining-1}:t);
 const report=projectLiveMacro(next,40000000);
 assert.equal(report.tiers.find(t=>t.rarity==="Rare").pulled,1);
 assert.equal(report.tiers.find(t=>t.rarity==="Common").pulled,47);
});
test("rejects unbalanced, duplicate, negative, missing or inconsistent counts",()=>{
 const flip=patch=>verified.map((t,i)=>i===0?{...t,...patch}:t);
 for(const rows of [flip({invalid_lines:1}),flip({pulled:48}),flip({opening_equity:0}),flip({remaining:0}),flip({conversion:0}),flip({printed:-1}),[...verified,verified[0]],verified.slice(1)])assert.throws(()=>projectLiveMacro(rows,40000000));
});
test("new public route is additive and aggregate view uses only serial inventory",()=>{
 const route=readFileSync(new URL("../server/cerealMacroReport.mjs",import.meta.url),"utf8");
 const sql=readFileSync(new URL("../server/migrations/cereal_macro_live_rarity_report.sql",import.meta.url),"utf8");
 assert.match(route,/path==='\/api\/public\/cereal\/macro\/live'/);
 assert.match(route,/live\?readCerealLiveMacro\(\):readCerealMacro\(\)/);
 assert.match(sql,/FROM ajine_private\.macro_official_journal/);
 assert.match(sql,/WHERE accounting_scope='collection1_serial_inventory'/);
 assert.match(sql,/GRANT SELECT ON ajine_private\.cereal_macro_live_rarity_report TO cereal_report_reader/);
 assert.doesNotMatch(sql,/card_serial_id|source_reference|transaction_id/);
});
