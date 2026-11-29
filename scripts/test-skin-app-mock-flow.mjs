import assert from 'node:assert/strict';
import {MOCK_NFT,MOCK_SCENARIOS,simulateMockNftScan} from '../src/skinAppMockFlow.js';
assert.equal(MOCK_NFT.exportStatus,'exported_not_burned');
assert.equal(MOCK_NFT.chip,'NFC_NOT_PROVISIONED');
assert.deepEqual(MOCK_SCENARIOS,['owner','other','incomplete']);
const owner=simulateMockNftScan('owner',1);
assert.equal(owner.event.result,'demo_owner_confirmed');
assert.equal(owner.notification,null);
const other=simulateMockNftScan('other',2);
assert.equal(other.event.result,'demo_valid_nft_not_owner');
assert.equal(other.notification.status,'preview_not_sent');
assert.equal(other.notification.scanEventId,other.event.id);
assert.equal(simulateMockNftScan('other',3,false).notification,null);
const incomplete=simulateMockNftScan('incomplete',4);
assert.equal(incomplete.event.result,'demo_verification_incomplete');
assert.equal(incomplete.notification,null);
for(const result of [owner,other,incomplete]){
 assert.equal(result.event.chipVerified,false);
 assert.equal(result.event.chainVerified,false);
 assert.equal(result.event.identityVerified,false);
 assert.equal(result.event.recordedToServer,false);
}
console.log('SKIN_APP_SYNTHETIC_FLOW_PASS');
