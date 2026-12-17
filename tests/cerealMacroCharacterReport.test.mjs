import test from "node:test";
import assert from "node:assert/strict";
import { projectSandboxCharacters, sandboxCharacterReleases } from "../server/cerealMacroCharacterReport.mjs";
import { readFileSync } from "node:fs";
const rows = sandboxCharacterReleases.map((r,i)=>({
  release_id:r.id,edition_code:"GLOBAL-MACRO-I",rarity_tier:r.rarity,
  lifetime_max_supply:String([60,25,10,4,1][i]),reserved_count:"0",confirmed_count:"0"
}));
test("verified five sandbox releases are a 100-unit subset of the global macro edition",()=>{
 const result=projectSandboxCharacters([...rows].reverse());
 assert.deepEqual(result.characters.map(c=>c.quantity),[60,25,10,4,1]);
 assert.deepEqual(result.total,{quantity:100,pulled:0,pending:0,remaining:100});
 assert.equal(result.collectionCode,"SANDBOX-PHARAOHS");
 assert.ok(!JSON.stringify(result).includes("release_id"));
 assert.ok(!JSON.stringify(result).includes(sandboxCharacterReleases[0].id));
});
test("pulls and pending reservations are real supply counters, not guesses",()=>{
 const changed=rows.map((r,i)=>i===0?{...r,confirmed_count:"7",reserved_count:"2"}:r);
 const result=projectSandboxCharacters(changed);
 assert.equal(result.characters[0].remaining,53);
 assert.deepEqual(result.total,{quantity:100,pulled:7,pending:2,remaining:93});
});
test("fails closed for missing, duplicate, out-of-scope and overallocated supply",()=>{
 assert.throws(()=>projectSandboxCharacters(rows.slice(1)));
 assert.throws(()=>projectSandboxCharacters([...rows.slice(0,-1),rows[0]]));
 assert.throws(()=>projectSandboxCharacters(rows.map((r,i)=>i===0?{...r,edition_code:"OTHER"}:r)));
 assert.throws(()=>projectSandboxCharacters(rows.map((r,i)=>i===0?{...r,confirmed_count:"60",reserved_count:"1"}:r)));
});
test("new report uses existing scoped reader and route guards without mutation",()=>{
 const service=readFileSync(new URL("../server/cerealMacroCharacterReport.mjs",import.meta.url),"utf8");
 const route=readFileSync(new URL("../server/cerealMacroReport.mjs",import.meta.url),"utf8");
 assert.match(service,/BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY/);
 assert.match(service,/AJINE_CEREAL_REPORT_DATABASE_URL/);
 assert.match(route,/path==='\/api\/public\/cereal\/macro\/characters'/);
 assert.match(route,/AJINE_CEREAL_REPORT_ENABLED/);
 assert.match(route,/req.method!=='GET'/);
 assert.doesNotMatch(service,/\b(?:INSERT INTO|UPDATE ajine_private|DELETE FROM)\b/);
});
