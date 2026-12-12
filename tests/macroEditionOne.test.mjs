import test from 'node:test';
import assert from 'node:assert/strict';
import {validateEdition} from '../server/macroEditionOne.mjs';
test('approved edition budget',()=>{
 const e=validateEdition();
 assert.equal(e.total,40000000);
 assert.equal(e.characterCount,13);
 assert.equal(e.tiers.length,10);
 assert.equal(e.tiers[0].capacity,1);
 assert.equal(e.tiers[1].capacity,2);
 assert.equal(e.tiers[7].capacity/e.tiers[6].capacity,4);
 assert.equal(e.distributionActive,false);
});
