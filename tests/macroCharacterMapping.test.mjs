import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMacroCharacterMapping} from '../server/macroCharacterMapping.mjs';
const characters=Array.from({length:12},(_,i)=>({id:i+1,character_code:'AJINE-'+String(i+1).padStart(2,'0')}));
const mapping=Array.from({length:13},(_,i)=>({slot:i+1,characterCode:i?'AJINE-'+String(i).padStart(2,'0'):'TEST-ULTIMATE',name:i===11?'Bare Pharaoh':i===12?'Grateful Pharaoh':'Test identity'}));
test('validates complete explicit mapping and preserves existing IDs',()=>{
 const p=validateMacroCharacterMapping(characters,mapping);
 assert.equal(p.slots.length,13);assert.equal(p.slots[1].characterId,1);assert.equal(p.plannedSupply,40000000);assert.equal(p.distributionActive,false);
});
test('rejects duplicate identities',()=>assert.throws(()=>validateMacroCharacterMapping(characters,mapping.map((m,i)=>i===2?{...m,characterCode:mapping[1].characterCode}:m)),/DUPLICATE/));
test('rejects unresolved ultimate',()=>assert.throws(()=>validateMacroCharacterMapping(characters,mapping.map((m,i)=>i===0?{...m,characterCode:'TBD'}:m)),/ULTIMATE/));
