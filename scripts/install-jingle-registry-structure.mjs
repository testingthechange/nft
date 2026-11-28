const base='https://directus-on-nft.onrender.com';
const token=process.env.AJINE_DIRECTUS_TOKEN;
const apply=process.argv.includes('--apply');
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
async function api(path,method='GET',body){
 const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error(method+' '+path+' HTTP '+r.status);
 return (await r.json()).data;
}
const collection='Jingle_Registry';
const definitions=[['jingle_id','string'],['current_owner_reference','string'],['registration_status','string'],['collectible_attributes','json'],['qr_verification_reference','string']];
await api('/users/me?fields=id');
const collections=await api('/collections');
const exists=collections.some(c=>c.collection===collection);
if(!exists&&apply)await api('/collections','POST',{collection,meta:{note:'Processed Jingle registry; private owner references; no burn data'},schema:{},fields:[{field:'id',type:'uuid',meta:{hidden:true,special:['uuid']},schema:{is_primary_key:true,has_auto_increment:false}}]});
const fields=exists||apply?await api('/fields/'+collection):[];
for(const [field,type] of definitions){
 const existing=fields.find(f=>f.field===field);
 if(existing){
  if(existing.type!==type||(field==='jingle_id'&&!existing.schema?.is_unique))throw Error('JINGLE_SCHEMA_CONFLICT '+field);
  continue;
 }
 if(apply)await api('/fields/'+collection,'POST',{field,type,meta:{},schema:{is_unique:field==='jingle_id',is_nullable:!['jingle_id','current_owner_reference','registration_status'].includes(field)}});
 console.log(apply?'CREATED':'PLANNED',field);
}
if(apply){
 const verified=await api('/fields/'+collection);
 for(const [field,type] of definitions)if(!verified.some(f=>f.field===field&&f.type===type&&(field!=='jingle_id'||f.schema?.is_unique)))throw Error('JINGLE_SCHEMA_READBACK_FAILED '+field);
}
console.log(apply?'JINGLE_REGISTRY_SCHEMA_PASS':'JINGLE_REGISTRY_DRY_RUN');
