import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectMacroPulls} from '../server/cerealMacroPullsReport.mjs';
const rows=[['Common',35455457,47],['Uncommon',4000060,6],['Rare',400025,0],['Medium Rare',100010,0],['Ultra Rare',40004,1],['Legendary',4001,0],['Grail',400,0],['Ultra Grail',40,0],['Mega Grail',2,0],['Ultimate',1,0]].map(([rarity,supply,pulled])=>({rarity,supply,pulled,capacity:40000000}));
test('54 confirmed prints reconcile; no pulls display true zero',()=>{
 const r=projectMacroPulls(rows);
 assert.equal(r.issued,54);assert.equal(r.available,39999946);
 assert.equal(r.tiers.find(t=>t.rarity==='Rare').pulled,0);
 assert.equal(r.tiers.find(t=>t.rarity==='Ultra Rare').remaining,40003);
});
test('rejects missing, duplicate and overdrawn tiers',()=>{
 for(const bad of [[],rows.slice(1),[...rows,rows[0]],rows.map((r,i)=>i? r:{...r,pulled:r.supply+1}),rows.map((r,i)=>i?r:{...r,pulled:null})])assert.throws(()=>projectMacroPulls(bad));
});
test('read-only aggregate uses physical confirmed print outflow and effective rarity once',()=>{
 const sql=readFileSync(new URL('../server/migrations/cereal_macro_pulls_report.sql',import.meta.url),'utf8');
 assert.match(sql,/event_type='PRINT_CONFIRMED'/);
 assert.match(sql,/account_code='INVENTORY_ASSET'/);
 assert.match(sql,/COALESCE\(l.destination_rarity,j.rarity_tier\)/);
 assert.match(sql,/GRANT SELECT/);
 assert.doesNotMatch(sql,/\b(?:INSERT INTO|DELETE FROM|UPDATE)\b/);
});
