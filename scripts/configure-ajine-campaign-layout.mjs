const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token) throw new Error("AJINE_DIRECTUS_TOKEN required");
const origin="https://directus-on-nft.onrender.com";
const c="AJINE_Campaigns";
async function req(path,method="GET",body){
 const r=await fetch(origin+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok) throw new Error(method+" "+path+" HTTP "+r.status);
 return (await r.json()).data;
}
const order=["campaign_name","collection_name","status","artwork","character","release_at","advertised_maximum","campaign_ceiling","initial_pool_size","current_pool_size","expansion_increment","expansion_enabled","edition_locked","final_edition_size","edition_size","first_copy_number","last_copy_number","distribution_method"];
const fields=await req("/fields/"+c);
if(order.some(k=>!fields.some(f=>f.field===k))) throw new Error("Campaign schema incomplete");
if(process.argv.includes("--apply")){
 for(const [i,k] of order.entries()) await req("/fields/"+c+"/"+k,"PATCH",{meta:{sort:i+1}});
 await req("/collections/"+c,"PATCH",{meta:{display_template:"{{campaign_name}}"}});
 const me=await req("/users/me?fields=id");
 const presets=await req("/presets?filter[collection][_eq]="+c+"&filter[user][_eq]="+encodeURIComponent(me.id));
 const columns=["campaign_name","collection_name","status","current_pool_size","campaign_ceiling","release_at"];
 const p=presets.find(x=>!x.bookmark);
 const data={layout:"tabular",layout_query:{...(p?.layout_query||{}),tabular:{...(p?.layout_query?.tabular||{}),fields:columns}}};
 if(p) await req("/presets/"+p.id,"PATCH",data);
 else await req("/presets","POST",{...data,collection:c,user:me.id});
 const verified=await req("/fields/"+c);
 if(order.some((k,i)=>verified.find(f=>f.field===k)?.meta?.sort!==i+1)) throw new Error("Field order readback failed");
 console.log("Campaign field order updated; refresh Directus. Table preset applies to token user.");
}else console.log(JSON.stringify(order));
