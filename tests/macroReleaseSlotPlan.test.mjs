import test from 'node:test';
import assert from 'node:assert/strict';
import {planMacroReleaseSlots} from '../server/macroReleaseSlotPlan.mjs';
const characters=Array.from({length:12},(_,i)=>({id:i+1,character_code:'AJINE-'+String(i+1).padStart(2,'0')}));
test('plans edition one slots while leaving character mapping unassigned',()=>{
 const p=planMacroReleaseSlots(characters,[]);
 assert.equal(p.slots.length,13);
 assert.equal(p.plannedSupply,40000000);
 assert.equal(p.slots.filter(s=>s.rarity==='Common').reduce((x,y)=>x+y.capacity,0),35455557);
 assert.ok(p.slots.every(s=>s.characterId===null));
 assert.equal(p.distributionActive,false);
});
test('existing releases demand explicit reconciliation',()=>assert.throws(()=>planMacroReleaseSlots(characters,[{id:1}]),/RECONCILIATION/));
test('missing or duplicate character IDs fail closed',()=>{
 assert.throws(()=>planMacroReleaseSlots(characters.slice(1),[]),/TWELVE/);
 assert.throws(()=>planMacroReleaseSlots([...characters.slice(0,11),characters[0]],[]),/DUPLICATE/);
});
