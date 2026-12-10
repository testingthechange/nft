const token=process.env.AJINE_DIRECTUS_ADMIN_TOKEN;
if(!token||process.env.INSTALL_MYSTERY_CARD_REGISTRY!=='YES')throw Error('INSTALL_AUTHORIZATION_REQUIRED');
const collection='Mystery_Card_Preview_Registry';
async function api(path,method='GET',body){
 const r=await fetch('https://directus-on-nft.onrender.com'+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+' '+path+' HTTP '+r.status);
 return r.status===204?null:(await r.json()).data;
}
if(!(await api('/collections')).some(c=>c.collection===collection))await api('/collections','POST',{collection,meta:{note:'Test previews only; not collectible assignments'},schema:{},fields:[{field:'id',type:'uuid',schema:{is_primary_key:true},meta:{special:['uuid'],hidden:true}}]});
const fields=[['registration_id','string',true],['album_id','string'],['copy_number','string'],['character_code','string'],['front_text','text'],['front_image','uuid'],['back_image','uuid'],['back_artwork','text'],['artwork_sha256','string'],['status','string'],['design_template','string']];
const existing=await api('/fields/'+collection);
for(const [field,type,unique] of fields){
 const old=existing.find(f=>f.field===field);
 if(old){if(old.type!==type||(unique&&!old.schema?.is_unique))throw Error('SCHEMA_MISMATCH '+field);continue;}
 await api('/fields/'+collection,'POST',{field,type,schema:{is_nullable:!unique,...(unique?{is_unique:true}:{})},meta:{}});
}
const actual=await api('/fields/'+collection);
for(const [field,type,unique] of fields)if(!actual.some(f=>f.field===field&&f.type===type&&(!unique||f.schema?.is_unique)))throw Error('VERIFY_FAILED '+field);
console.log('PASS: Mystery Card preview registry installed');
