// Install only release-mode defaults; never update existing item rows.
const apply=process.argv.includes("--apply");
const choices=[{text:"Pending Selection",value:"pending"},{text:"Standard Album Release",value:"standard"},{text:"Album Arena Release",value:"arena"}];
const targets=[
 {base:"https://directus-otul.onrender.com",collection:"player_manifests",token:process.env.AJINE_COMMERCIAL_SCHEMA_TOKEN},
 {base:"https://directus-on-nft.onrender.com",collection:"AJINE_Album_Campaigns",token:process.env.AJINE_DIRECTUS_TOKEN}
];
if(targets.some(t=>!t.token))throw Error("BOTH_DIRECTUS_SCHEMA_TOKENS_REQUIRED");
async function request(t,path,method="GET",body){
 const r=await fetch(t.base+path,{method,headers:{Authorization:"Bearer "+t.token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(t.collection+" "+method+" "+r.status);
 return (await r.json()).data;
}
const plans=[];
for(const t of targets){
 const path="/fields/"+t.collection;
 const field=(await request(t,path)).find(f=>f.field==="release_type");
 if(field&&field.type!=="string")throw Error("RELEASE_TYPE_CONFLICT");
 plans.push({t,path,field});
}
for(const {t,path,field} of plans){
 if(apply){
  if(!field){
   // Create nullable without default first, so existing rows are not backfilled.
   await request(t,path,"POST",{field:"release_type",type:"string",schema:{is_nullable:true},meta:{interface:"select-dropdown",options:{choices}}});
  }
  await request(t,path+"/release_type","PATCH",{schema:{default_value:"pending"}});
  const verified=await request(t,path+"/release_type");
  if(verified.schema?.default_value!=="pending")throw Error("DEFAULT_VERIFY_FAILED "+t.collection);
 }
 console.log(JSON.stringify({collection:t.collection,apply,previousDefault:field?.schema?.default_value??null,defaultVerified:apply,existingItemsUpdated:false}));
}
