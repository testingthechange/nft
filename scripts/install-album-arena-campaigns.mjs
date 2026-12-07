// Separate Album Arena schema. No Jingle schema or records are modified.
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN required");
const base="https://directus-on-nft.onrender.com", collection="AJINE_Album_Campaigns",apply=process.argv.includes("--apply");
async function req(path,method="GET",body){
 const r=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+" "+path+" HTTP "+r.status);
 return (await r.json()).data;
}
const fields=[
 ...["campaign_name","album_id","artist_name"].map(field=>({field,type:"string",meta:{interface:"input",required:true}})),
 {field:"artwork",type:"uuid",meta:{interface:"file-image",special:["file"]}},
 {field:"status",type:"string",schema:{default_value:"draft"},meta:{interface:"select-dropdown",options:{choices:[{text:"Draft",value:"draft"}]},note:"Publication will be enabled in a later stage."}},
 ...["prepaid_price_cents","initial_pool_size","campaign_ceiling","expansion_increment","first_copy_number","last_copy_number"].map(field=>({field,type:"integer",meta:{interface:"input",required:true}})),
 ...["current_pool_size","final_edition_size"].map(field=>({field,type:"integer",meta:{interface:"input",readonly:true}})),
 {field:"expansion_enabled",type:"boolean",schema:{default_value:false},meta:{interface:"boolean"}},
 {field:"edition_locked",type:"boolean",schema:{default_value:false},meta:{interface:"boolean",readonly:true}},
 {field:"rarity_chart",type:"json",meta:{interface:"input-code",options:{language:"json"},note:"Draft rarity ranges and quantities; execution validation pending."}},
 ...["opens_at","release_at"].map(field=>({field,type:"timestamp",meta:{interface:"datetime"}})),
 {field:"release_mode",type:"string",schema:{default_value:"manual"},meta:{interface:"select-dropdown",options:{choices:[{text:"Manual",value:"manual"},{text:"Scheduled",value:"scheduled"}]}}}
];
const exists=(await req("/collections")).some(x=>x.collection===collection);
const path="/fields/"+collection, existing=exists?await req(path):[];
for(const f of fields){const old=existing.find(x=>x.field===f.field);if(old&&old.type!==f.type)throw Error("Conflicting field "+f.field);}
const missing=fields.filter(f=>!existing.some(x=>x.field===f.field));
const relations=await req("/relations");
const rel=relations.find(x=>x.collection===collection&&x.field==="artwork");
if(rel&&rel.related_collection!=="directus_files")throw Error("Conflicting artwork relation");
console.log(JSON.stringify({collection,mode:apply?"apply":"dry-run",exists,missing:missing.map(x=>x.field),jingleChanged:false}));
if(apply){
 if(!exists)await req("/collections","POST",{collection,meta:{icon:"album",note:"Separate Album Arena draft campaigns",display_template:"{{campaign_name}}"},schema:{}});
 for(const f of missing)await req(path,"POST",f);
 if(!rel)await req("/relations","POST",{collection,field:"artwork",related_collection:"directus_files"});
 const verified=await req(path), links=await req("/relations");
 if(fields.some(f=>!verified.some(x=>x.field===f.field&&x.type===f.type))||!links.some(x=>x.collection===collection&&x.field==="artwork"&&x.related_collection==="directus_files"))throw Error("Readback failed");
 console.log("Separate Album Arena board installed. Draft only; no campaign records created.");
}
