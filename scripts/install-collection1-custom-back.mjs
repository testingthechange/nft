const origin='https://directus-on-nft.onrender.com', collection='AJINE_Characters', field='custom_back_artwork';
const token=process.env.AJINE_DIRECTUS_TOKEN, apply=process.argv.includes('--apply');
if(!token)throw Error('DIRECTUS_TOKEN_REQUIRED');
async function api(path,method='GET',body){
 const r=await fetch(origin+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(method+' '+path+' HTTP '+r.status);
 return r.status===204?null:(await r.json()).data;
}
async function inspect(){
 const fields=await api('/fields/'+collection), relations=await api('/relations');
 const f=fields.find(x=>x.field===field), rel=relations.find(x=>x.collection===collection&&x.field===field);
 if(f&&(f.type!=='uuid'||f.schema?.is_nullable!==true))throw Error('CUSTOM_BACK_FIELD_MISMATCH');
 if(rel&&rel.related_collection!=='directus_files')throw Error('CUSTOM_BACK_RELATION_MISMATCH');
 return {fieldExists:!!f,relationExists:!!rel};
}
const before=await inspect();
if(apply){
 if(!before.fieldExists)await api('/fields/'+collection,'POST',{field,type:'uuid',schema:{is_nullable:true},meta:{interface:'file-image',special:['file'],note:'Optional custom Mystery back; empty uses generated design.'}});
 if(!before.relationExists)await api('/relations','POST',{collection,field,related_collection:'directus_files',schema:{on_delete:'SET NULL'}});
 const after=await inspect();
 if(!after.fieldExists||!after.relationExists)throw Error('CUSTOM_BACK_READBACK_FAILED');
}
console.log(JSON.stringify({collection,field,apply,before,recordsUnchanged:true,inventoryChanged:false}));
