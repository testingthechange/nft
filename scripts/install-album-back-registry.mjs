// Run with an NFT Directus administrator token, never a browser token.
// Additive schema only. No rules seeded, no registration or artwork execution.
const origin='https://directus-on-nft.onrender.com';
const token=process.env.AJINE_DIRECTUS_ADMIN_TOKEN;
if(!token || process.env.INSTALL_ALBUM_BACK_REGISTRY!=='YES') throw Error('Explicit installation authorization and NFT Directus admin token required');
async function api(path,method='GET',body){
 const r=await fetch(origin+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+' '+path+' HTTP '+r.status);
 return r.status===204?null:(await r.json()).data;
}
const schemas={
 Album_Edition_Rules:[
 ['album_id','string'],['campaign_id','string'],['rules_version','string'],['edition','string'],['rarity','string'],
 ['background_color_name','string'],['background_color_hex','string'],['text_color_hex','string'],
 ['start_copy','integer'],['end_copy','integer'],['edition_quantity','integer'],['design_template','string'],['enabled','boolean']
 ],
 Album_Back_Registry:[
 ['registration_id','string',true],['album_id','string'],['copy_number','string'],['manifest_id','string'],
 ['rules_version','string'],['edition','string'],['rarity','string'],['background_color_name','string'],
 ['background_color_hex','string'],['text_color_hex','string'],['back_artwork','text'],
 ['artwork_sha256','string'],['generated_at','timestamp'],['status','string'],['design_template','string']
 ]
};
for(const [collection,fields] of Object.entries(schemas)){
 const collections=await api('/collections');
 if(!collections.some(c=>c.collection===collection)){
  await api('/collections','POST',{collection,meta:{note:'AJINE beta album artwork; server managed'},schema:{},fields:[{field:'id',type:'uuid',schema:{is_primary_key:true},meta:{special:['uuid'],hidden:true}}]});
 }
 let existing=await api('/fields/'+collection);
 for(const [field,type,unique] of fields){
  const old=existing.find(f=>f.field===field);
  if(old){if(old.type!==type || (unique && !old.schema?.is_unique))throw Error('Schema mismatch: '+collection+'.'+field);continue;}
  await api('/fields/'+collection,'POST',{field,type,schema:{is_nullable:!unique,...(unique?{is_unique:true}:{})},meta:{}});
 }
 existing=await api('/fields/'+collection);
 for(const [field,type,unique] of fields){
  const actual=existing.find(f=>f.field===field);
  if(!actual||actual.type!==type||(unique&&!actual.schema?.is_unique))throw Error('Verification failed: '+collection+'.'+field);
 }
 console.log(JSON.stringify({collection,verified:true,fields:fields.length}));
}
console.log('PASS: schema only; verify Directus role permissions before enabling generator');
