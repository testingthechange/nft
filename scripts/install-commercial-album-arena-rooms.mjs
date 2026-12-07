const token=process.env.AJINE_COMMERCIAL_DIRECTUS_ADMIN_TOKEN;
if(!token)throw Error("AJINE_COMMERCIAL_DIRECTUS_ADMIN_TOKEN_REQUIRED");
const apply=process.argv.includes("--apply");
const base="https://directus-otul.onrender.com",collection="AJINE_Album_Arena_Rooms";
async function req(path,method="GET",body){
 const r=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+" "+path+" "+r.status);
 return (await r.json()).data;
}
const fields=["album_id","manifest_id","campaign_id","album_title","artist_name","manifest_url","source_artwork_url","release_type","initial_pool_size","current_pool_size","campaign_ceiling"].map(field=>({field,type:field.endsWith("_size")||field==="campaign_ceiling"?"integer":"string",schema:{is_nullable:field==="source_artwork_url",...(field==="album_id"?{is_unique:true}:{})}}));
const exists=(await req("/collections")).some(c=>c.collection===collection);
if(!exists&&apply)await req("/collections","POST",{collection,meta:{note:"NFT-owned Album Arena room projection"},schema:{},fields:[{field:"id",type:"integer",schema:{is_primary_key:true,has_auto_increment:true}}]});
let current=exists||apply?await req("/fields/"+collection):[];
const missing=fields.filter(f=>!current.some(c=>c.field===f.field));
for(const f of fields){const c=current.find(x=>x.field===f.field);if(c&&(c.type!==f.type||(f.field==="album_id"&&c.schema?.is_unique!==true)))throw Error("FIELD_CONFLICT_"+f.field);}
if(apply){for(const f of missing)await req("/fields/"+collection,"POST",f);current=await req("/fields/"+collection);for(const f of fields){const c=current.find(x=>x.field===f.field);if(!c||c.type!==f.type||(f.field==="album_id"&&c.schema?.is_unique!==true))throw Error("VERIFY_"+f.field);}}
console.log(JSON.stringify({collection,apply,missing:missing.map(f=>f.field),schemaVerified:apply,recordsCreated:false}));
