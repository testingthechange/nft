// Draft-only manifest identity fields. No campaign records modified.
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN required");
const url="https://directus-on-nft.onrender.com/fields/AJINE_Album_Campaigns";
async function req(method="GET",body){const r=await fetch(url,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});if(!r.ok)throw Error(method+" HTTP "+r.status);return (await r.json()).data;}
const fields=["manifest_id","manifest_url","album_title","source_artwork_url"].map(field=>({field,type:"string",meta:{interface:"input",readonly:true}}));
const existing=await req();
for(const f of fields){const old=existing.find(x=>x.field===f.field);if(old&&old.type!==f.type)throw Error("Field conflict "+f.field);}
const missing=fields.filter(f=>!existing.some(x=>x.field===f.field));
console.log(JSON.stringify({missing:missing.map(x=>x.field),apply:process.argv.includes("--apply")}));
if(process.argv.includes("--apply")){for(const f of missing)await req("POST",f);const v=await req();if(fields.some(f=>!v.some(x=>x.field===f.field&&x.type===f.type)))throw Error("Readback failed");console.log("Album Arena manifest fields installed.");}
