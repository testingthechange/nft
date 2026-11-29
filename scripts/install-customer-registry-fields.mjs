// Additive schema only. No customer records or permissions are changed.
const base='https://directus-on-nft.onrender.com';
const token=process.env.AJINE_DIRECTUS_TOKEN;
const apply=process.argv.includes('--apply');
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
const collection='Owners_Accounts';
const definitions=[
 {field:'customer_identity_lookup',type:'string',schema:{is_unique:true,is_nullable:true}},
 {field:'customer_encrypted_payload',type:'json',schema:{is_nullable:true}},
 {field:'ajine_customer_id',type:'string',schema:{is_unique:true,is_nullable:true}},
 {field:'clerk_user_id',type:'string',schema:{is_unique:true,is_nullable:true}},
 {field:'clerk_issuer',type:'string',schema:{is_nullable:true}},
 {field:'customer_registered_at',type:'timestamp',schema:{is_nullable:true}}
];
async function api(path,method='GET',body){
 const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error(method+' '+path+' HTTP '+r.status);
 return (await r.json()).data;
}
function check(fields,required){
 for(const d of definitions){
  const f=fields.find(x=>x.field===d.field);
  if(!f){if(required)throw Error('CUSTOMER_SCHEMA_MISSING '+d.field);continue;}
  if(f.type!==d.type||(d.schema.is_unique&&!f.schema?.is_unique))throw Error('CUSTOMER_SCHEMA_CONFLICT '+d.field);
 }
}
await api('/users/me?fields=id');
const path='/fields/'+collection;
const fields=await api(path);
check(fields,false);
for(const d of definitions){
 if(fields.some(f=>f.field===d.field))continue;
 if(apply)await api(path,'POST',{...d,meta:{note:'Private customer registration identity'}});
 console.log(apply?'CREATED':'PLANNED',d.field);
}
if(apply)check(await api(path),true);
console.log(apply?'CUSTOMER_REGISTRY_SCHEMA_PASS':'CUSTOMER_REGISTRY_DRY_RUN');
