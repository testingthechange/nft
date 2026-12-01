import {strict as assert} from 'node:assert';
import {resolveVerifiedClerkEmail,marketplaceClerkRecipientResolver} from '../server/marketplaceClerkVerifiedEmail.mjs';
const id='user_ABC123',key='sk_test_abcdefghijklmnopqrstuvwxyz';
const user={id,primary_email_address_id:'id_primary',email_addresses:[
 {id:'id_other',email_address:'other@example.com',verification:{status:'verified'}},
 {id:'id_primary',email_address:'seller@example.com',verification:{status:'verified'}}]};
let calls=0;
const mock=async(url,opts)=>{calls++;assert.equal(url,'https://api.clerk.com/v1/users/'+id);assert.equal(opts.method,'GET');assert.equal(opts.headers.Authorization,'Bearer '+key);return {ok:true,json:async()=>user}};
const resolved=await resolveVerifiedClerkEmail(id,{secretKey:key,fetchImpl:mock});
assert.equal(resolved.email,'seller@example.com');assert.equal(resolved.emailVerified,true);
assert.equal((await marketplaceClerkRecipientResolver({secretKey:key,fetchImpl:mock})(id)).accountId,id);
await assert.rejects(()=>resolveVerifiedClerkEmail('SYNTHETIC_SELLER_201',{secretKey:key,fetchImpl:mock}),/CLERK_ACCOUNT_ID_REQUIRED/);
assert.equal(calls,2);
await assert.rejects(()=>resolveVerifiedClerkEmail(id,{secretKey:'',fetchImpl:mock}),/CLERK_BACKEND_KEY_NOT_CONFIGURED/);
const unverified=async()=>({ok:true,json:async()=>({...user,email_addresses:[{id:'id_primary',email_address:'seller@example.com',verification:{status:'unverified'}}]})});
await assert.rejects(()=>resolveVerifiedClerkEmail(id,{secretKey:key,fetchImpl:unverified}),/CLERK_PRIMARY_EMAIL_NOT_VERIFIED/);
const mismatched=async()=>({ok:true,json:async()=>({...user,id:'user_OTHER'})});
await assert.rejects(()=>resolveVerifiedClerkEmail(id,{secretKey:key,fetchImpl:mismatched}),/CLERK_ACCOUNT_NOT_ELIGIBLE/);
const blocked=async()=>({ok:true,json:async()=>({...user,banned:true})});
await assert.rejects(()=>resolveVerifiedClerkEmail(id,{secretKey:key,fetchImpl:blocked}),/CLERK_ACCOUNT_NOT_ELIGIBLE/);
console.log('Clerk verified recipient resolver: PASS');
