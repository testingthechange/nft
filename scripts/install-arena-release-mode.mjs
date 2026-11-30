const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN required");
const apply=process.argv.includes("--apply");
const base="https://directus-on-nft.onrender.com";
async function request(path,method="GET",body){
 const r=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error(method+" "+path+" HTTP "+r.status);
 return (await r.json()).data;
}
const fields=await request("/fields/AJINE_Campaigns");
const mode=fields.find(f=>f.field==="release_mode");
const date=fields.find(f=>f.field==="release_at");
if(!date||date.type!=="timestamp")throw Error("Release field missing");
if(mode&&mode.type!=="string")throw Error("Conflicting release mode");
console.log(JSON.stringify({apply,modeField:mode?"present":"missing",dateNullable:date.schema?.is_nullable}));
if(apply){
 if(!mode)await request("/fields/AJINE_Campaigns","POST",{field:"release_mode",type:"string",schema:{default_value:"manual",is_nullable:true},meta:{interface:"select-dropdown",options:{choices:[{text:"Manual Release",value:"manual"},{text:"Scheduled Release",value:"scheduled"}]},note:"Manual release has no scheduled date. Scheduled requires a date."}});
 if(date.schema?.is_nullable===false)throw Error("Release date is NOT NULL; database migration required before clearing it");
 await request("/fields/AJINE_Campaigns/release_at","PATCH",{meta:{interface:"datetime",required:false,note:"Optional for Manual Release. Required for Scheduled Release."}});
 const check=await request("/fields/AJINE_Campaigns");
 if(!check.some(f=>f.field==="release_mode"&&f.type==="string"))throw Error("Release mode readback failed");
 console.log("Manual Release field installed. Existing campaign values unchanged.");
}
