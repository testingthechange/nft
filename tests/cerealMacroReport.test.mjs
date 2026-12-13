import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileMacro} from '../server/cerealMacroReport.mjs';
const row={rarity_tier:'Common',root:'35455457',injected:'100',reserved:'0',distributed:'0'};
const other={rarity_tier:'Other',root:'4544443',injected:'0',reserved:'0',distributed:'0'};
test('conserves edition supply',()=>assert.equal(reconcileMacro([row,other],40000000).total,40000000));
test('rejects imbalance',()=>assert.throws(()=>reconcileMacro([row],40000000)));
test('rejects negative inventory',()=>assert.throws(()=>reconcileMacro([{...row,root:-1}],99)));
