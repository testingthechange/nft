// Updates Directus presentation metadata only; never modifies campaign records.
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN required");
const base="https://directus-on-nft.onrender.com";
const path="/fields/AJINE_Campaigns/release_at";
async function req(method="GET",payload){
 const response=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(payload?{body:JSON.stringify(payload)}:{}),redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error(method+" release_at HTTP "+response.status);
 return (await response.json()).data;
}
const field=await req();
if(field.field!=="release_at"||field.type!=="timestamp"||field.meta?.interface!=="datetime")throw Error("CAMPAIGN_RELEASE_FIELD_UNEXPECTED");
const options={...(field.meta.options||{}),use24:false,tz:"America/Los_Angeles"};
console.log(JSON.stringify({mode:process.argv.includes("--apply")?"apply":"preview",field:"release_at",options,preservesCampaignData:true}));
if(process.argv.includes("--apply")){
 await req("PATCH",{meta:{options,note:"Choose a Pacific Time date and time with AM/PM. 1:10 PM is 13:10; verify before saving."}});
 const check=await req();
 if(check.meta?.options?.use24!==false||check.meta?.options?.tz!=="America/Los_Angeles")throw Error("RELEASE_12H_READBACK_FAILED");
 console.log("Release time picker set to 12-hour AM/PM, America/Los_Angeles. Campaign dates unchanged.");
}
