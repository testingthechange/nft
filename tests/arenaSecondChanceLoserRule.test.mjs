import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeArenaSecondChanceAllocation} from '../server/arenaSecondChanceLoserRule.mjs';

const secret='example-test-secret-do-not-use-in-production-12345';
const seats=Array.from({length:1000},(_,i)=>({
  seatNumber:i+1,registrationId:'REG-'+(i+1),albumId:'ALBUM-TEST',
  copyNumber:'COPY-'+(i+1),resultsFinalized:true,
  microWon:i<100,macroWon:false,
}));
const args={campaignId:42,dropExecutionId:'DROP-42',seats,distributionPercentage:2,secret};

test('2 percent of 900 confirmed double losers selects 18',()=>{
 const a=proposeArenaSecondChanceAllocation(args);
 const b=proposeArenaSecondChanceAllocation({...args,seats:[...seats].reverse()});
 assert.equal(a.totalSeats,1000);
 assert.equal(a.winners,100);
 assert.equal(a.eligibleLosers,900);
 assert.equal(a.secondChanceSelected,18);
 assert.equal(a.losersWithoutSecondChance,882);
 assert.equal(a.status,'pending_atomic_ledger_persistence');
 assert.equal(a.assigned,false);
 assert.equal(a.issued,false);
 assert.equal(a.inventoryChanged,false);
 assert.deepEqual(a.selections,b.selections);
 assert.equal(new Set(a.selections.map(x=>x.proposedSecondChanceId)).size,18);
 assert.ok(a.selections.every(x=>x.seatNumber>100));
});

test('zero percentage selects nobody, independently of Arena size',()=>{
 const a=proposeArenaSecondChanceAllocation({...args,distributionPercentage:0});
 assert.equal(a.selections.length,0);
});

test('requires finalized outcome for every seat and rejects duplicates',()=>{
 for (const bad of [
  [{...seats[0],resultsFinalized:false},...seats.slice(1)],
  [{...seats[0],macroWon:null},...seats.slice(1)],
  [seats[0],{...seats[1],seatNumber:1},...seats.slice(2)],
  [seats[0],{...seats[1],registrationId:'REG-1'},...seats.slice(2)],
 ]) assert.throws(()=>proposeArenaSecondChanceAllocation({...args,seats:bad}),/SECOND_CHANCE_SEAT_NOT_FINAL_OR_DUPLICATE/);
});

test('rejects bad configuration and short secret',()=>{
 assert.throws(()=>proposeArenaSecondChanceAllocation({...args,distributionPercentage:101}),/SECOND_CHANCE_INPUT_INVALID/);
 assert.throws(()=>proposeArenaSecondChanceAllocation({...args,secret:'short'}),/SECOND_CHANCE_INPUT_INVALID/);
});
