const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN_REQUIRED");
const apply=process.argv.includes("--apply");
const base="https://directus-on-nft.onrender.com";
const collection="AJINE_Album_Campaigns";
async function request(path,method="GET",body){
 const r=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+" "+path+" "+r.status);
 return (await r.json()).data;
}
const fields=[
 {field:"album_release_at",type:"timestamp",schema:{is_nullable:true},meta:{interface:"datetime",note:"Public commercial album release time"}},
 {field:"schedule_hold",type:"boolean",schema:{is_nullable:false,default_value:true},meta:{interface:"boolean",note:"Keep campaign scheduling disabled until explicitly approved"}}
];
const path="/fields/"+collection;
const existing=await request(path);
if(!Array.isArray(existing))throw Error("SCHEMA_UNREADABLE");
for(const name of ["opens_at","release_at"])if(!existing.some(f=>f.field===name))throw Error("MISSING_EXISTING_"+name);
for(const f of fields){
 const old=existing.find(x=>x.field===f.field);
 if(old&&old.type!==f.type)throw Error("FIELD_TYPE_CONFLICT_"+f.field);
 if(old&&f.field==="schedule_hold"&&(old.schema?.default_value!==true||old.schema?.is_nullable!==false))throw Error("HOLD_SCHEMA_CONFLICT");
}
const missing=fields.filter(f=>!existing.some(x=>x.field===f.field));
console.log(JSON.stringify({collection,apply,missing:missing.map(f=>f.field)}));
if(apply){
 for(const f of missing)await request(path,"POST",f);
 const verified=await request(path);
 for(const f of fields){
  const actual=verified.find(x=>x.field===f.field);
  if(actual?.type!==f.type)throw Error("VERIFY_FAILED_"+f.field);
  if(f.field==="schedule_hold"&&(actual.schema?.default_value!==true||actual.schema?.is_nullable!==false))throw Error("HOLD_VERIFY_FAILED");
 }
 console.log("Album Arena schedule fields verified. No campaign activation performed.");
}
