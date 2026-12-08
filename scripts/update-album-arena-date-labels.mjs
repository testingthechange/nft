// Update display metadata only; never write campaign records.
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error("AJINE_DIRECTUS_TOKEN_REQUIRED");
const base="https://directus-on-nft.onrender.com";
const collection="AJINE_Album_Campaigns";
const apply=process.argv.includes("--apply");
const fields=[
 ["opens_at","Arena Release Date and Time",18],
 ["album_release_at","Arena Mode Album Release Date and Time",19],
 ["release_at","Drop Date and Time",20],
 ["release_mode",null,25]
];
async function request(path,method="GET",body){
 const r=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},redirect:"error",signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+" "+path+" "+r.status);
 return (await r.json()).data;
}
const path="/fields/"+collection;
const existing=await request(path);
for(const [field,label,sort] of fields){
 const current=existing.find(f=>f.field===field);
 if(!current?.meta)throw Error("MISSING_FIELD "+field);
 if(label&&current.meta.interface!=="datetime")throw Error("UNEXPECTED_INTERFACE "+field);
}
for(const [field,label,sort] of fields){
 const current=existing.find(f=>f.field===field);
 const meta={sort};
 if(label){
  meta.translations=[...(current.meta.translations||[]).filter(t=>t.language!=="en-US"),{language:"en-US",translation:label}];
  meta.display="datetime";
  meta.display_options={...current.meta.display_options,format:"MMM d, yyyy h:mm a"};
  meta.note="Enter the scheduled date and time in your local timezone. For Pacific scheduling, use America/Los_Angeles on your device.";
 }
 if(apply)await request(path+"/"+field,"PATCH",{meta});
}
const verified=apply?await request(path):existing;
console.log(JSON.stringify({apply,fields:verified.filter(f=>fields.some(([name])=>name===f.field)).map(f=>({field:f.field,sort:f.meta.sort,translations:f.meta.translations,display_options:f.meta.display_options})),campaignRecordsChanged:false}));
