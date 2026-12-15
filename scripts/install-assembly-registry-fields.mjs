const token=process.env.AJINE_DIRECTUS_ADMIN_TOKEN;
if(!token||process.env.AJINE_CONFIRM_ASSEMBLY_REGISTRY!=='YES')throw Error('INSTALL_AUTHORIZATION_REQUIRED');
const collection='Mystery_Card_Preview_Registry';
async function api(path,method='GET',body){
 const r=await fetch('https://directus-on-nft.onrender.com'+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+' '+path+' HTTP '+r.status);
 return r.status===204?null:(await r.json()).data;
}
const fields=['assignment_ref','release_code','rarity_tier','artwork_pair_sha256','front_sha256','back_sha256','assembly_status'];
const existing=await api('/fields/'+collection);
for(const field of ['registration_id','album_id','copy_number','character_code'])if(!existing.some(f=>f.field===field&&f.type==='string'))throw Error('EXISTING_IDENTITY_SCHEMA_MISMATCH '+field);
for(const field of fields){
 const old=existing.find(f=>f.field===field);
 if(old&&(old.type!=='string'||old.schema?.is_nullable!==true))throw Error('SCHEMA_MISMATCH '+field);
}
for(const field of fields)if(!existing.some(f=>f.field===field))await api('/fields/'+collection,'POST',{field,type:'string',schema:{is_nullable:true},meta:{note:'Assembly reference; null for legacy previews'}});
const actual=await api('/fields/'+collection);
for(const field of fields)if(!actual.some(f=>f.field===field&&f.type==='string'&&f.schema?.is_nullable===true))throw Error('VERIFY_FAILED '+field);
console.log(JSON.stringify({verified:true,collection,fields,existingRecordsChanged:false}));
