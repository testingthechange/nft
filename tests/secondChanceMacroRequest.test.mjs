import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeArenaSecondChanceAllocation} from '../server/arenaSecondChanceLoserRule.mjs';
import {buildSecondChanceMacroRequest,validateSecondChanceMacroRequest} from '../server/secondChanceMacroRequest.mjs';

const seats=Array.from({length:1000},(_,i)=>({seatNumber:i+1,registrationId:'REG'+(i+1),albumId:'ALBUM',copyNumber:'COPY'+(i+1),resultsFinalized:true,microWon:i<100,macroWon:false}));
const secret='unit-test-secret-must-be-longer-than-32-characters';
function proposal(percentage) {
 const p=proposeArenaSecondChanceAllocation({campaignId:42,dropExecutionId:'DROP-42',seats,distributionPercentage:percentage,secret});
 return {...p,schemaVersion:'arena.second-chance.directus-proposal.v1'};
}

test('sends precisely 18 selected registrations, no card allocation',()=>{
 const selection=proposal(2);
 const json=buildSecondChanceMacroRequest(selection);
 const request=JSON.parse(json);
 assert.equal(request.count,18);
 assert.equal(request.inventorySource,'global_macro_universe');
 assert.equal(request.execute,false);
 assert.equal(new Set(request.recipients.map(r=>r.registrationId)).size,18);
 assert.deepEqual(new Set(request.recipients.map(r=>r.registrationId)),new Set(selection.selections.map(s=>s.registrationId)));
 assert.ok(request.recipients.every(r=>r.secondChanceId.startsWith('SC-') && r.seatNumber>100));
 const ack=validateSecondChanceMacroRequest(json);
 assert.equal(ack.accepted,false);
 assert.equal(ack.allocated,0);
 assert.equal(ack.inventoryChanged,false);
});
test('zero percent requests no recipients',()=>{
 const request=JSON.parse(buildSecondChanceMacroRequest(proposal(0)));
 assert.equal(request.count,0);
 assert.deepEqual(request.recipients,[]);
});
test('rejects bad recipients and attempted execution',()=>{
 const p=proposal(2);
 assert.throws(()=>buildSecondChanceMacroRequest({...p,selections:p.selections.slice(1)}),/SECOND_CHANCE_PROPOSAL_REQUIRED/);
 const valid=JSON.parse(buildSecondChanceMacroRequest(p));
 assert.throws(()=>validateSecondChanceMacroRequest(JSON.stringify({...valid,execute:true})),/INVALID_SECOND_CHANCE_MACRO_REQUEST/);
 const duplicate={...valid,recipients:[...valid.recipients.slice(0,-1),valid.recipients[0]]};
 assert.throws(()=>validateSecondChanceMacroRequest(JSON.stringify(duplicate)),/INVALID_SECOND_CHANCE_MACRO_RECIPIENT/);
});
