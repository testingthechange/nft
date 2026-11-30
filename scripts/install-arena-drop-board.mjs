const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN required");
const apply=process.argv.includes("--apply");
const base="https://directus-on-nft.onrender.com";
const path="/fields/AJINE_Campaigns";
async function req(path,method="GET",body){
 const r=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error(method+" "+path+" HTTP "+r.status);
 return (await r.json()).data;
}
const fields=[
 {field:"drop_execution_status",type:"string",meta:{interface:"input",readonly:true,note:"Not executed when empty. Backend-owned execution state."}},
 {field:"drop_execution_id",type:"uuid",meta:{interface:"input",readonly:true,note:"Unique execution reference, assigned by future execution engine."}},
 {field:"drop_verified_paid_quantity",type:"integer",meta:{interface:"input",readonly:true}},
 {field:"drop_locked_edition_size",type:"integer",meta:{interface:"input",readonly:true}},
 {field:"drop_executed_at",type:"timestamp",meta:{interface:"datetime",readonly:true}},
 {field:"drop_allocation_method",type:"string",meta:{interface:"input",readonly:true,note:"Recorded allocation algorithm version at execution."}}
];
const existing=await req(path);
for(const f of fields){const e=existing.find(x=>x.field===f.field);if(e&&e.type!==f.type)throw Error("Conflicting field "+f.field);}
const missing=fields.filter(f=>!existing.some(e=>e.field===f.field));
console.log(JSON.stringify({mode:apply?"apply":"preview",missing:missing.map(f=>f.field)}));
if(apply){
 for(const f of missing)await req(path,"POST",f);
 const verified=await req(path);
 if(fields.some(f=>!verified.some(e=>e.field===f.field&&e.type===f.type&&e.meta?.readonly===true)))throw Error("Drop board readback failed");
 console.log("Arena drop execution board installed. No drop executed or collectibles generated.");
}
