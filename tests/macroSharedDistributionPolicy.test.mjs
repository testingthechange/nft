import test from 'node:test';
import assert from 'node:assert/strict';
import {selectMacroRelease} from '../server/macroSharedDistributionPolicy.mjs';
const rows=[{releaseId:'root',available:990},{releaseId:'collection2',available:10,distributionChannel:'shared'}];
test('both channels have identical selection for every possible draw',()=>{
 for(let i=0;i<1000;i++)assert.equal(selectMacroRelease(rows,{channel:'normal',draw:()=>i}),selectMacroRelease(rows,{channel:'special',draw:()=>i}));
});
test('new collection is available through normal distribution',()=>{
 assert.equal(selectMacroRelease(rows,{channel:'normal',draw:()=>999}),'collection2');
});
test('reject exclusive Second Chance inventory',()=>{
 assert.throws(()=>selectMacroRelease([{releaseId:'new',available:10,distributionChannel:'special'}],{channel:'special'}),/CHANNEL_RESTRICTED/);
});
