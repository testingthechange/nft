// NFT Directus campaign registry installer. Dry run unless --apply.
const origin = "https://directus-on-nft.onrender.com";
const collection = "AJINE_Campaigns";
const token = process.env.AJINE_DIRECTUS_TOKEN;
const apply = process.argv.includes("--apply");
if (!token) throw new Error("AJINE_DIRECTUS_TOKEN required");
async function request(path, method="GET", body) {
  const res = await fetch(origin+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!res.ok) throw new Error(method+" "+path+" HTTP "+res.status);
  return (await res.json()).data;
}
const fields = [
 ...["advertised_maximum","campaign_ceiling","initial_pool_size","current_pool_size","expansion_increment","final_edition_size"].map(field=>({field,type:"integer",meta:{interface:"input",readonly:["current_pool_size","final_edition_size"].includes(field)}})),
 {field:"expansion_enabled",type:"boolean",schema:{default_value:false},meta:{interface:"boolean"}},
 {field:"edition_locked",type:"boolean",schema:{default_value:false},meta:{interface:"boolean",readonly:true}},
 {field:"campaign_name",type:"string",meta:{required:true,interface:"input"}},
 {field:"collection_name",type:"string",meta:{required:true,interface:"input"}},
 {field:"character",type:"integer",meta:{required:true,interface:"select-dropdown-m2o",special:["m2o"]}},
 {field:"artwork",type:"uuid",meta:{required:true,interface:"file-image",special:["file"]}},
 {field:"edition_size",type:"integer",meta:{required:true,interface:"input"}},
 {field:"first_copy_number",type:"integer",meta:{required:true,interface:"input"}},
 {field:"last_copy_number",type:"integer",meta:{required:true,interface:"input"}},
 {field:"distribution_method",type:"string",schema:{default_value:"randomized"},meta:{interface:"input"}},
 {field:"release_at",type:"timestamp",meta:{interface:"datetime"}},
 {field:"status",type:"string",schema:{default_value:"draft"},meta:{interface:"select-dropdown",options:{choices:[{text:"Draft",value:"draft"}]}}},
];
const collections = await request("/collections");
if(!collections.some(c=>c.collection==="AJINE_Characters")) throw new Error("Character library missing");
const exists=collections.some(c=>c.collection===collection);
const existing=exists?await request("/fields/"+collection):[];
const missing=fields.filter(f=>!existing.some(e=>e.field===f.field));
const relations=await request("/relations");
const targets=[["character","AJINE_Characters"],["artwork","directus_files"]];
for(const [field,target] of targets){
 const rel=relations.find(r=>r.collection===collection&&r.field===field);
 if(rel&&rel.related_collection!==target) throw new Error("Conflicting relationship "+field);
}
console.log(JSON.stringify({mode:apply?"apply":"dry_run",collection,exists,missing:missing.map(f=>f.field),noInventoryGeneration:true},null,2));
if(apply){
 if(!exists) await request("/collections","POST",{collection,meta:{icon:"event",note:"Draft collectible campaigns; no release execution"},schema:{}});
 for(const field of missing) await request("/fields/"+collection,"POST",field);
 for(const [field,target] of targets) if(!relations.some(r=>r.collection===collection&&r.field===field)) await request("/relations","POST",{collection,field,related_collection:target});
 const verified=await request("/fields/"+collection);
 const verifiedRelations=await request("/relations");
 if(fields.some(f=>!verified.some(v=>v.field===f.field))||targets.some(([f,t])=>!verifiedRelations.some(r=>r.collection===collection&&r.field===f&&r.related_collection===t))) throw new Error("Readback failed");
 console.log("Campaign registry installed and read back. No campaign or inventory created.");
}
