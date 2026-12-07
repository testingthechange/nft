// Optional source opt-in field; default false. Never publishes campaigns.
const token=process.env.AJINE_THIRD_PARTY_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_THIRD_PARTY_DIRECTUS_TOKEN required");
const path="/fields/player_manifests/album_arena_enabled",base="https://directus-otul.onrender.com",apply=process.argv.includes("--apply");
async function req(p,method="GET",body){
 const r=await fetch(base+p,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
 if(r.status===404&&method==="GET")return null;
 if(!r.ok)throw Error("DIRECTUS_"+method+"_"+r.status);
 return (await r.json()).data;
}
const existing=await req(path);
if(existing&&(existing.type!=="boolean"||existing.schema?.default_value!==false))throw Error("ARENA_FIELD_CONFLICT");
console.log(JSON.stringify({collection:"player_manifests",field:"album_arena_enabled",exists:Boolean(existing),apply}));
if(apply){
 if(!existing)await req("/fields/player_manifests","POST",{field:"album_arena_enabled",type:"boolean",schema:{default_value:false},meta:{interface:"boolean",note:"Opt a live published manifest into Album Arena draft creation; does not publish or sell."}});
 const verified=await req(path);
 if(!verified||verified.type!=="boolean"||verified.schema?.default_value!==false)throw Error("ARENA_OPT_IN_READBACK_FAILED");
 console.log("Third Party Album Arena opt-in installed; existing manifests remain unselected.");
}
