const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN required");
const apply=process.argv.includes("--apply");
const base="https://directus-on-nft.onrender.com";
const collection="AJINE_Campaigns";
async function req(path,method="GET",body){
 const r=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error(method+" "+path+" HTTP "+r.status);
 return (await r.json()).data;
}
const fields=[
 {field:"demand_review_at",type:"timestamp",meta:{interface:"datetime",note:"Manual demand review date. Does not automatically change ceiling."}},
 {field:"sales_opened_at",type:"timestamp",meta:{interface:"datetime",readonly:true}},
 {field:"confirmed_paid_quantity",type:"integer",meta:{interface:"input",readonly:true}},
 {field:"reserved_quantity",type:"integer",meta:{interface:"input",readonly:true}},
 {field:"paid_last_24h",type:"integer",meta:{interface:"input",readonly:true}},
 {field:"paid_previous_24h",type:"integer",meta:{interface:"input",readonly:true}},
 {field:"demand_metrics_at",type:"timestamp",meta:{interface:"datetime",readonly:true}},
 {field:"ceiling_revised_at",type:"timestamp",meta:{interface:"datetime",readonly:true}}
];
const path="/fields/"+collection;
const existing=await req(path);
const missing=fields.filter(f=>!existing.some(e=>e.field===f.field));
for(const f of fields){const e=existing.find(x=>x.field===f.field);if(e&&e.type!==f.type)throw Error("Conflicting field "+f.field);}
console.log(JSON.stringify({mode:apply?"apply":"preview",missing:missing.map(f=>f.field)}));
if(apply){
 for(const f of missing)await req(path,"POST",f);
 const verified=await req(path);
 if(fields.some(f=>!verified.some(e=>e.field===f.field&&e.type===f.type)))throw Error("Analytics readback failed");
 console.log("Campaign demand analytics fields installed. No campaign values changed.");
}
