import test from 'node:test';
import assert from 'node:assert/strict';
import {recordOneTransfer} from '../scripts/record-one-amoy-transfer.mjs';

test('operator recording is disabled without an explicit opt-in',async()=>{
 await assert.rejects(recordOneTransfer('a3d25456-982e-4c75-b31b-83f64bec1295',{env:{}}),/TRANSFER_EXECUTION_DISABLED/);
});
test('invalid bid identifiers are rejected before signer use',async()=>{
 await assert.rejects(recordOneTransfer('invalid',{env:{AJINE_AMOY_TRANSFER_EXECUTE:'RECORD_ONE_AMOY_TRANSFER'}}),/INVALID_BID_ID/);
});
test('mint or burn signer activity blocks recording',async()=>{
 await assert.rejects(recordOneTransfer('a3d25456-982e-4c75-b31b-83f64bec1295',{env:{AJINE_AMOY_TRANSFER_EXECUTE:'RECORD_ONE_AMOY_TRANSFER',AJINE_AMOY_BURN_ENABLED:'true'}}),/SHARED_SIGNER_ACTIVE/);
});

test('automated transfers require a dedicated signing key',async()=>{
 await assert.rejects(recordOneTransfer('a3d25456-982e-4c75-b31b-83f64bec1295',{env:{AJINE_AMOY_TRANSFER_EXECUTE:'RECORD_ONE_AMOY_TRANSFER'}}),/DEDICATED_TRANSFER_SIGNER_REQUIRED/);
});
