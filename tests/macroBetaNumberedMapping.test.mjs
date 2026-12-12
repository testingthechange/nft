import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMacroBetaNumberedMapping} from '../server/macroBetaNumberedMapping.mjs';
test('approved numbered Beta assignments preserve exact capacities',()=>{
 const characters=Array.from({length:12},(_,i)=>({id:i+1,character_code:'AJINE-'+String(i+1).padStart(2,'0')}));
 const p=buildMacroBetaNumberedMapping(characters);
 assert.deepEqual(p.slots.map(s=>s.capacity),[1,2,40,400,4000,40000,50000,50000,200000,200000,4000000,17727779,17727778]);
 assert.equal(p.slots[0].characterCode,'AJINE-13');
 assert.equal(p.slots[0].characterId,null);
 assert.deepEqual(p.slots.slice(1).map(s=>s.characterId),characters.map(c=>c.id));
 assert.equal(p.plannedSupply,40000000);
 assert.equal(p.distributionActive,false);
});
