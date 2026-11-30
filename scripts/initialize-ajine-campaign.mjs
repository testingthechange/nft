const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token) throw new Error("AJINE_DIRECTUS_TOKEN required");
const base="https://directus-on-nft.onrender.com/items/AJINE_Campaigns";
async function request(url,method="GET",body){
 const res=await fetch(url,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
 if(!res.ok) throw new Error(method+" HTTP "+res.status);
 return (await res.json()).data;
}
const rows=await request(base+"?filter[status][_eq]=draft&limit=2");
if(rows.length!==1) throw new Error("Exactly one saved draft campaign required");
const row=rows[0];
if(!row.artwork||!row.character||!row.campaign_name||!row.collection_name) throw new Error("Save artwork, character and campaign names first");
if(row.edition_locked||row.final_edition_size|| (row.current_pool_size!=null && row.current_pool_size!==0 && row.current_pool_size!==500)) throw new Error("Existing edition state cannot be reset");
const settings={initial_pool_size:500,current_pool_size:500,advertised_maximum:5000,campaign_ceiling:5000,expansion_increment:500,expansion_enabled:true,edition_size:500,first_copy_number:1,last_copy_number:500,distribution_method:"randomized"};
console.log(JSON.stringify({id:row.id,campaign:row.campaign_name,artwork:row.artwork,settings},null,2));
if(process.argv.includes("--apply")){
 const fresh=await request(base+"/"+encodeURIComponent(row.id));
 if(fresh.status!=="draft"||fresh.edition_locked||fresh.final_edition_size||Object.keys(settings).some(k=>fresh[k]!==row[k])) throw new Error("Campaign changed; retry");
 await request(base+"/"+encodeURIComponent(row.id),"PATCH",settings);
 const verified=await request(base+"/"+encodeURIComponent(row.id));
 if(verified.status!=="draft"||verified.artwork!==row.artwork||Object.entries(settings).some(([k,v])=>verified[k]!==v)) throw new Error("Readback failed");
 console.log("Draft campaign initialized. No inventory generated or publication performed.");
}
