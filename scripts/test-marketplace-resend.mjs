import assert from "node:assert/strict";
import {marketplaceEmailReadiness,sendMarketplaceEmail,buildMarketplaceTestEmail} from "../server/marketplaceResend.mjs";
const env={
 RESEND_API_KEY:"re_test_key_only_123456789",AJINE_MARKETPLACE_EMAIL_ENABLED:"true",
 AJINE_MARKETPLACE_EMAIL_FROM:"notifications@example.test",AJINE_MARKETPLACE_EMAIL_TEST_TO:"operator@example.test",
 AJINE_MARKETPLACE_EMAIL_OPERATOR_TOKEN:"0".repeat(40)
};
assert.deepEqual(marketplaceEmailReadiness(env),{
 enabled:true,apiKeyPresent:true,fromConfigured:true,testRecipientConfigured:true,operatorTokenConfigured:true
});
let calls=0;
const fakeFetch=async(url,opts)=>{
 calls++;assert.equal(url,"https://api.resend.com/emails");
 assert.equal(opts.headers["Idempotency-Key"],"marketplace-test-event-001");
 const msg=JSON.parse(opts.body);assert.deepEqual(msg.to,["operator@example.test"]);
 assert.equal(msg.from,"notifications@example.test");
 return {ok:true,json:async()=>({id:"email-test-id"})};
};
const sample=buildMarketplaceTestEmail();
const result=await sendMarketplaceEmail({recipient:env.AJINE_MARKETPLACE_EMAIL_TEST_TO,
 subject:sample.subject,body:sample.body,noticeId:"test-event-001",env,fetchImpl:fakeFetch});
assert.equal(result.providerId,"email-test-id");
assert.equal(calls,1);
await assert.rejects(()=>sendMarketplaceEmail({recipient:"invalid",subject:"x",body:"x",
 noticeId:"test-event-001",env,fetchImpl:fakeFetch}),/INVALID/);
await assert.rejects(()=>sendMarketplaceEmail({recipient:env.AJINE_MARKETPLACE_EMAIL_TEST_TO,subject:"x",body:"x",
 noticeId:"test-event-001",env:{...env,AJINE_MARKETPLACE_EMAIL_ENABLED:"false"},fetchImpl:fakeFetch}),/NOT_CONFIGURED/);
assert.equal(calls,1);
console.log("MARKETPLACE_RESEND_TRANSPORT_TEST_PASS");
