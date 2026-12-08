// Install pending defaults for new albums only. Never modify existing item records.
const apply=process.argv.includes("--apply");
const choices=[{text:"Pending Selection",value:"pending"},{text:"Standard Album Release",value:"standard"},{text:"Album Arena Release",value:"arena"}];
const targets=[
 {base:"https://directus-otul.onrender.com",collection:"player_manifests",token:process.env.AJINE_COMMERCIAL_SCHEMA_TOKEN,email:process.env.AJINE_COMMERCIAL_ADMIN_EMAIL,password:process.env.AJINE_COMMERCIAL_ADMIN_PASSWORD},
 {base:"https://directus-on-nft.onrender.com",collection:"AJINE_Album_Campaigns",token:process.env.AJINE_DIRECTUS_TOKEN}
];
async function authenticate(t){
 if(t.email||t.password){
  if(!t.email||!t.password)throw Error(t.collection+" ADMIN_LOGIN_INCOMPLETE");
  const r=await fetch(t.base+"/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:t.email,password:t.password}),redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error(t.collection+" ADMIN_LOGIN_HTTP_"+r.status);
  const result=await r.json();
  if(typeof result?.data?.access_token!=="string"||!result.data.access_token)throw Error(t.collection+" ADMIN_LOGIN_TOKEN_MISSING");
  t.token=result.data.access_token;
 }
 if(!t.token)throw Error(t.collection+" ADMIN_CREDENTIALS_REQUIRED");
}
async function request(t,path,method="GET",body){
 const r=await fetch(t.base+path,{method,headers:{Authorization:"Bearer "+t.token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(t.collection+" "+method+" HTTP_"+r.status);
 return (await r.json()).data;
}
const plans=[];
for(const t of targets){
 await authenticate(t);
 const path="/fields/"+t.collection;
 const fields=await request(t,path);
 if(!Array.isArray(fields))throw Error(t.collection+" INVALID_FIELDS_RESPONSE");
 const field=fields.find(f=>f.field==="release_type");
 if(field&&field.type!=="string")throw Error(t.collection+" RELEASE_TYPE_CONFLICT");
 plans.push({t,path,field});
}
for(const {t,path,field} of plans){
 if(apply){
  if(!field){
   // Nullable field without a default first ensures existing albums are not retroactively pending.
   await request(t,path,"POST",{field:"release_type",type:"string",schema:{is_nullable:true},meta:{interface:"select-dropdown",options:{choices}}});
  }
  await request(t,path+"/release_type","PATCH",{schema:{default_value:"pending"}});
  const verified=await request(t,path+"/release_type");
  if(verified?.schema?.default_value!=="pending")throw Error("DEFAULT_VERIFY_FAILED "+t.collection);
 }
 console.log(JSON.stringify({collection:t.collection,apply,previousDefault:field?.schema?.default_value??null,defaultVerified:apply,existingItemsUpdated:false}));
}
