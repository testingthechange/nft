import test from 'node:test';
import assert from 'node:assert/strict';
import {secondChanceGeneratorBoard} from '../server/secondChanceGeneratorBoard.mjs';
const configuration={enabled:false,distributionPercentage:0,inventorySource:'global_macro_universe',maximumExtraCardsPerAlbum:1,totalDistributed:0};
const run=c=>JSON.parse(secondChanceGeneratorBoard(JSON.stringify({schemaVersion:'second-chance.request.v1',configuration:c})));
test('board returns configuration without executing',()=>{
 for(const enabled of [false,true]){
 const c={...configuration,enabled};
 const result=run(c);
 assert.deepEqual(result.configuration,c);
 for(const k of ['executionEnabled','eligibilityEvaluated','assigned','inventoryChanged']) assert.equal(result[k],false);
 }
});
test('reject invalid configuration',()=>{
 for(const patch of [{distributionPercentage:-1},{distributionPercentage:101},{distributionPercentage:'2'},{inventorySource:'other'},{maximumExtraCardsPerAlbum:2},{totalDistributed:-1},{enabled:'true'}]) assert.throws(()=>run({...configuration,...patch}),/INVALID_SECOND_CHANCE_CONFIGURATION/);
});
