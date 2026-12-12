// NFT Directus schema only. No IDs generated, assigned or redeemed.
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
const base='https://directus-on-nft.onrender.com';
const collection='AJINE_Second_Chance_Registry';
const apply=process.argv.includes('--apply');
async function request(path,method='GET',body){
 const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+' '+path+' '+r.status);
 return (await r.json()).data;
}
const fields=[
 {field:'second_chance_id',type:'string',schema:{max_length:67,is_nullable:false,is_unique:true},meta:{readonly:true}},
 {field:'macro_request_id',type:'string',schema:{max_length:200,is_nullable:false},meta:{readonly:true}},
 {field:'generated_at',type:'timestamp',schema:{is_nullable:false},meta:{readonly:true}},
 {field:'status',type:'string',schema:{default_value:'generated',is_nullable:false},meta:{readonly:true}}
];
const exists=(await request('/collections')).some(c=>c.collection===collection);
if(apply&&!exists)await request('/collections','POST',{collection,meta:{singleton:false,icon:'confirmation_number',note:'Permanent Second Chance ID registry. No card allocation.'},schema:{},fields:[{field:'id',type:'integer',schema:{is_primary_key:true,has_auto_increment:true},meta:{hidden:true}}]});
const path='/fields/'+collection;
const existing=exists||apply?await request(path):[];
for(const f of fields){
 const old=existing.find(x=>x.field===f.field);
 if(old&&(old.type!==f.type||old.schema?.is_nullable!==false||(f.schema.is_unique&&!old.schema?.is_unique)))throw Error('FIELD_SCHEMA_CONFLICT '+f.field);
 if(apply&&!old)await request(path,'POST',f);
}
if(apply){
 const actual=await request(path);
 for(const f of fields){
 const a=actual.find(x=>x.field===f.field);
 if(!a||a.type!==f.type||a.schema?.is_nullable!==false||(f.schema.is_unique&&!a.schema?.is_unique))throw Error('SCHEMA_VERIFY_FAILED '+f.field);
 }
}
console.log(JSON.stringify({collection,apply,missing:fields.filter(f=>!existing.some(x=>x.field===f.field)).map(f=>f.field),schemaVerified:apply,idsGenerated:0,inventoryChanged:false}));
