const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
const apply=process.argv.includes('--apply');
const url='https://directus-on-nft.onrender.com/fields/AJINE_Second_Chance_Registry';
async function call(method='GET',body){
 const r=await fetch(url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error('REGISTRY_SCHEMA_'+r.status);
 return (await r.json()).data;
}
const fields=[
 ...['original_mystery_card_id','reward_mystery_card_id','macro_allocation_ref'].map(field=>({field,type:'string',schema:{is_nullable:true,is_unique:true},meta:{readonly:true}})),
 {field:'reward_rarity',type:'string',schema:{is_nullable:true},meta:{readonly:true}},
 {field:'assigned_at',type:'timestamp',schema:{is_nullable:true},meta:{readonly:true}}
];
const before=await call();
function valid(a,f){return a&&a.type===f.type&&a.schema?.is_nullable===true&&(!f.schema.is_unique||a.schema?.is_unique===true);}
for(const f of fields){
 const a=before.find(x=>x.field===f.field);
 if(a&&!valid(a,f))throw Error('FIELD_CONFLICT '+f.field);
 if(!a&&apply)await call('POST',f);
}
if(apply){const after=await call();for(const f of fields)if(!valid(after.find(a=>a.field===f.field),f))throw Error('VERIFY_FAILED '+f.field);}
console.log(JSON.stringify({schemaVerified:apply,missing:fields.filter(f=>!before.some(a=>a.field===f.field)).map(f=>f.field),inventoryChanged:false}));
