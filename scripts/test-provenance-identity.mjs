import assert from 'node:assert/strict';
import {createInterface} from 'node:readline/promises';
import {requestProvenancePin,verifyProvenancePin,provenanceProfile,revokeProvenanceSession} from '../server/provenanceIdentity.mjs';
import {resolveRegisteredSkinCustomer} from '../server/encryptedCustomerRegistration.mjs';
const email=process.env.PROVENANCE_TEST_EMAIL;
const rl=createInterface({input:process.stdin,output:process.stdout});
let token;
try{
 assert.ok(email,'TEST_EMAIL_REQUIRED');
 const expected=await resolveRegisteredSkinCustomer(email);
 assert.ok(expected,'REGISTERED_CUSTOMER_REQUIRED');
 console.log('PASS registered customer');
 assert.equal((await provenanceProfile('0'.repeat(64))).status,401);
 const challenge=await requestProvenancePin(email);
 assert.equal(challenge.status,200);
 assert.match(challenge.challengeId,/^[a-f0-9]{64}$/);
 console.log('PIN requested; check registered mailbox.');
 const code=(await rl.question('Enter received PIN: ')).trim();
 const wrong=code==='000000'?'000001':'000000';
 assert.equal((await verifyProvenancePin(challenge.challengeId,wrong)).status,401);
 console.log('PASS incorrect PIN rejected');
 const verified=await verifyProvenancePin(challenge.challengeId,code);
 assert.equal(verified.status,200);
 token=verified.sessionToken;
 assert.match(token,/^[a-f0-9]{64}$/);
 assert.equal((await verifyProvenancePin(challenge.challengeId,code)).status,401);
 console.log('PASS PIN verified; replay rejected');
 const profile=await provenanceProfile(token);
 assert.equal(profile.status,200);
 assert.ok(profile.firstName===expected.firstName&&profile.lastName===expected.lastName&&profile.email===expected.email,'PROFILE_MISMATCH');
 console.log('PASS registered profile matched');
 await revokeProvenanceSession(token);
 assert.equal((await provenanceProfile(token)).status,401);
 console.log('PASS logout; session rejected');
 console.log('PASS PROVENANCE IDENTITY');
}catch(e){console.error('FAIL PROVENANCE IDENTITY:',e.code||e.name);process.exitCode=1;}
finally{rl.close();if(token)await revokeProvenanceSession(token);}
