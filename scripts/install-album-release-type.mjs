// Add the NFT-owned release decision without changing existing campaign settings.
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN_REQUIRED");
const base="https://directus-on-nft.onrender.com";
const collection="AJINE_Album_Campaigns";
const apply=process.argv.includes("--apply");
async function request(path,method="GET",body){
 const r=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+" "+path+" "+r.status);
 return (await r.json()).data;
}
const path="/fields/"+collection;
const field={field:"release_type",type:"string",schema:{is_nullable:true},meta:{interface:"select-dropdown",note:"Pending selection blocks activation. Existing campaigns remain unchanged until reviewed.",options:{choices:[{text:"Pending Selection",value:"pending"},{text:"Standard Album Release",value:"standard"},{text:"Album Arena Release",value:"arena"}]}}};
const existing=(await request(path)).find(f=>f.field===field.field);
if(existing&&existing.type!=="string")throw Error("RELEASE_TYPE_CONFLICT");
if(apply&&!existing)await request(path,"POST",field);
if(apply&&!(await request(path)).some(f=>f.field==="release_type"&&f.type==="string"))throw Error("RELEASE_TYPE_VERIFY_FAILED");
console.log(JSON.stringify({apply,missing:!existing,collection,existingCampaignsChanged:false}));
