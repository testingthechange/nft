const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token) throw Error("AJINE_DIRECTUS_TOKEN required");
const url="https://directus-on-nft.onrender.com/fields/AJINE_Campaigns/status";
async function req(method="GET",body){
 const r=await fetch(url,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok) throw Error(method+" HTTP "+r.status);
 return (await r.json()).data;
}
const field=await req();
const choices=[{text:"Draft",value:"draft"},{text:"Published",value:"published"}];
if(process.argv.includes("--apply")){
 await req("PATCH",{meta:{options:{...field.meta.options,choices}}});
 const verified=await req();
 if(!choices.every(c=>verified.meta.options.choices.some(v=>v.value===c.value))) throw Error("Status readback failed");
 console.log("Publication choice installed. No campaign records changed.");
}else console.log(JSON.stringify(choices));
