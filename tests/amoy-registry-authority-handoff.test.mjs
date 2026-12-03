import test from 'node:test';
import assert from 'node:assert/strict';
import {handoffRegistryAuthority} from '../scripts/handoff-amoy-registry-authority.mjs';

test('cannot authorize registry without exact operator confirmation',async()=>{
 await assert.rejects(handoffRegistryAuthority({env:{}}),/HANDOFF_DISABLED/);
});
test('cannot authorize registry without exact expected new public address',async()=>{
 await assert.rejects(handoffRegistryAuthority({env:{AJINE_REGISTRY_HANDOFF_CONFIRM:'AUTHORIZE_AJINE_TRANSFER_SIGNER_ON_AMOY'}}),/HANDOFF_TARGET_NOT_CONFIRMED/);
});
test('cannot change registry authority if scheduled automation is enabled',async()=>{
 await assert.rejects(handoffRegistryAuthority({env:{
  AJINE_REGISTRY_HANDOFF_CONFIRM:'AUTHORIZE_AJINE_TRANSFER_SIGNER_ON_AMOY',
  AJINE_REGISTRY_HANDOFF_TARGET:'0x1cEd80FD7B7Fea620E3acC7C158CCaAdA1e89596',
  AJINE_OWNERSHIP_AUTOMATION_ENABLED:'true'
 }}),/AUTOMATION_MUST_REMAIN_DISABLED/);
});
test('cannot change registry authority without local custody signing key',async()=>{
 await assert.rejects(handoffRegistryAuthority({env:{
  AJINE_REGISTRY_HANDOFF_CONFIRM:'AUTHORIZE_AJINE_TRANSFER_SIGNER_ON_AMOY',
  AJINE_REGISTRY_HANDOFF_TARGET:'0x1cEd80FD7B7Fea620E3acC7C158CCaAdA1e89596',
  AJINE_OWNERSHIP_AUTOMATION_ENABLED:'false'
 }}),/LOCAL_CUSTODY_KEY_REQUIRED/);
});
