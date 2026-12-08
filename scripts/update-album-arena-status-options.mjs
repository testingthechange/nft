const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN_REQUIRED");
const url="https://directus-on-nft.onrender.com/fields/AJINE_Album_Campaigns/status";
const apply=process.argv.includes("--apply");
async function request(method="GET",body){
 const r=await fetch(url,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+" "+r.status);
 return (await r.json()).data;
}
const field=await request();
if(field.meta?.interface!=="select-dropdown"||!Array.isArray(field.meta.options?.choices))throw Error("UNEXPECTED_STATUS_INTERFACE");
const choices=field.meta.options.choices;
if(!choices.some(c=>c.value==="draft"))throw Error("DRAFT_OPTION_MISSING");
const missing=!choices.some(c=>c.value==="published");
if(apply&&missing)await request("PATCH",{meta:{options:{...field.meta.options,choices:[...choices,{text:"Published",value:"published"}]}}});
const verified=apply?await request():field;
if(apply&&!verified.meta.options.choices.some(c=>c.value==="published"))throw Error("VERIFY_FAILED");
console.log(JSON.stringify({apply,choices:verified.meta.options.choices,campaignRecordsChanged:false}));
