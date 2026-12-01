// Server-only Resend transport. Not connected to synthetic Skin App mock events.
// Production callers must verify recipient ownership and persist the notice first.
const EMAIL_RE=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
function validAddress(value){
 return typeof value==="string"&&value.length<=254&&EMAIL_RE.test(value);
}
function escapeHtml(value){
 return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
export function marketplaceEmailReadiness(env=process.env){
 const from=env.AJINE_MARKETPLACE_EMAIL_FROM;
 const testTo=env.AJINE_MARKETPLACE_EMAIL_TEST_TO;
 return {
  enabled:env.AJINE_MARKETPLACE_EMAIL_ENABLED==="true",
  apiKeyPresent:typeof env.RESEND_API_KEY==="string"&&env.RESEND_API_KEY.startsWith("re_")&&env.RESEND_API_KEY.length>12,
  fromConfigured:validAddress(from),
  testRecipientConfigured:validAddress(testTo),
  operatorTokenConfigured:typeof env.AJINE_MARKETPLACE_EMAIL_OPERATOR_TOKEN==="string"&&env.AJINE_MARKETPLACE_EMAIL_OPERATOR_TOKEN.length>=32
 };
}
export async function sendMarketplaceEmail({recipient,subject,body,noticeId,fetchImpl=fetch,env=process.env}){
 const checks=marketplaceEmailReadiness(env);
 if(!checks.enabled||!checks.apiKeyPresent||!checks.fromConfigured)throw Error("MARKETPLACE_EMAIL_NOT_CONFIGURED");
 if(!validAddress(recipient)||typeof subject!=="string"||subject.length<1||subject.length>160||
   typeof body!=="string"||body.length<1||body.length>5000||
   typeof noticeId!=="string"||! /^[a-zA-Z0-9_-]{8,128}$/.test(noticeId))throw Error("MARKETPLACE_EMAIL_INVALID");
 const response=await fetchImpl("https://api.resend.com/emails",{
  method:"POST",
  headers:{
   "Authorization":"Bearer "+env.RESEND_API_KEY,
   "Content-Type":"application/json",
   "Idempotency-Key":"marketplace-"+noticeId
  },
  body:JSON.stringify({
   from:env.AJINE_MARKETPLACE_EMAIL_FROM,
   to:[recipient],
   subject,
   text:body,
   html:'<div style="font-family:Arial,sans-serif;white-space:pre-wrap">'+escapeHtml(body)+'</div>'
  }),
  signal:AbortSignal.timeout(12000)
 });
 if(!response.ok)throw Error("MARKETPLACE_EMAIL_PROVIDER_REJECTED_"+response.status);
 const responseData=await response.json();
 if(!responseData?.id||typeof responseData.id!=="string")throw Error("MARKETPLACE_EMAIL_RESPONSE_INVALID");
 return {accepted:true,providerId:responseData.id};
}
export function buildMarketplaceTestEmail(){
 return {subject:"Block Radius marketplace email delivery test",
 body:"This is a delivery test for the Block Radius NFT marketplace. No buyer offer, listing, payment, or ownership transfer was created."};
}
