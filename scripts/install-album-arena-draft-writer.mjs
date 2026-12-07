// Add durable identity protection and permit incomplete, unpublished drafts.
// Dry-run by default. Does not create or modify campaign records or Jingle schemas.
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN required");
const base="https://directus-on-nft.onrender.com";
const path="/fields/AJINE_Album_Campaigns";
const apply=process.argv.includes("--apply");
async function req(p,method="GET",body){
 const response=await fetch(base+p,{
  method,
  headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
  redirect:"error",
  signal:AbortSignal.timeout(15000),
  ...(body?{body:JSON.stringify(body)}:{})
 });
 if(!response.ok)throw Error(method+" "+p+" HTTP "+response.status);
 return (await response.json()).data;
}
const fields=await req(path);
const id=fields.find(x=>x.field==="album_id");
if(!id||id.type!=="string")throw Error("ALBUM_ID_FIELD_MISSING");
const optional=["prepaid_price_cents","first_copy_number","last_copy_number"];
for(const name of optional){
 const f=fields.find(x=>x.field===name);
 if(!f||f.type!=="integer")throw Error("MISSING_INTEGER_FIELD_"+name);
}
const changes=[];
if(id.schema?.is_unique!==true)changes.push(["album_id",{schema:{is_unique:true}}]);
for(const name of optional){
 const field=fields.find(x=>x.field===name);
 if(field.meta?.required===true||field.schema?.is_nullable!==true){
  changes.push([name,{meta:{required:false},schema:{is_nullable:true}}]);
 }
}
console.log(JSON.stringify({collection:"AJINE_Album_Campaigns",mode:apply?"apply":"dry-run",changes:changes.map(x=>x[0]),jingleChanged:false}));
if(apply){
 for(const [name,body] of changes)await req(path+"/"+name,"PATCH",body);
 const updated=await req(path);
 if(updated.find(x=>x.field==="album_id")?.schema?.is_unique!==true)throw Error("UNIQUE_ID_NOT_VERIFIED");
 for(const name of optional){
  const f=updated.find(x=>x.field===name);
  if(f?.meta?.required===true||f?.schema?.is_nullable!==true)throw Error("OPTIONAL_FIELD_NOT_VERIFIED_"+name);
 }
 console.log("Album Arena draft-writer schema ready. No campaign records created.");
}
