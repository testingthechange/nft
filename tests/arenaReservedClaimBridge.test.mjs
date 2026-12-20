import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaReservedClaimBridge} from '../server/arenaReservedClaimBridge.mjs';
const id='12345678-1234-1234-1234-123456789abc',ownerRef='user_Test',token='a'.repeat(64);
const env={AJINE_RESERVED_ARENA_CLAIM_BRIDGE_TOKEN:token,AJINE_RESERVED_ARENA_CHECKOUT_ENABLED:'true',AJINE_RESERVED_ARENA_ENTRY_ENABLED:'true',STRIPE_TEST_SECRET_KEY:'sk_test_fake',AJINE_CAMPAIGN_DATABASE_URL:'test',AJINE_COMMERCIAL_READONLY_DATABASE_URL:'test',AJINE_DIRECTUS_PREPRINT_READ_ENABLED:'true'};
const terms={reservationId:id,ownerRef,albumId:'ALBUM-BETA-share_930655',copyNumber:55,priceCents:3500};
const payment={...terms,amountCents:3500,verified:true};
async function call(action,overrides={},body={},headers={authorization:'Bearer '+token}){
 let output,events=[];
 await arenaReservedClaimBridge({method:'POST',headers},{},'/api/internal/arena-reserved-claim',(_,status,data)=>{output={status,data}},async()=>({action,reservationId:id,ownerRef,registrationId:'42',...body}),{
 env,openDb:async()=>({end:async()=>events.push('end')}),prepare:async()=>events.push('prepare'),context:async()=>terms,
 checkout:async()=>({copyNumber:55,priceCents:3500}),payment:async()=>payment,registrationProof:async()=>{events.push('proof');return {registrationId:'42'}},issue:async()=>{events.push('issue');return {issued:true}},...overrides});
 return {...output,events};
}
test('private token required and browser origin blocked',async()=>{assert.equal((await call('prepare',{}, {},{})).status,401);assert.equal((await call('prepare',{}, {},{authorization:'Bearer '+token,origin:'https://thirdparty-tz9x.onrender.com'})).status,401);});
test('disabled and invalid owner fail without writes',async()=>{assert.equal((await call('prepare',{env:{...env,AJINE_RESERVED_ARENA_CHECKOUT_ENABLED:'false'}})).status,503);assert.equal((await call('prepare',{}, {ownerRef:'wrong'})).status,409);});
test('prepare and verify exact paid terms; issue only after readback',async()=>{assert.deepEqual((await call('prepare')).events,['prepare','end']);assert.equal((await call('payment')).data.payment.copyNumber,55);assert.deepEqual((await call('issue')).events,['proof','issue','end']);assert.equal((await call('issue',{payment:async()=>({...payment,amountCents:1})})).status,409);});
