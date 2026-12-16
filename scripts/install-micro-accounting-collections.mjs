// Directus reporting shells only. Commercial copy allocation remains authoritative.
import {pathToFileURL} from 'node:url';
const edition='Edition_Micro';
const relation='album_edition';
const field=(name,type,extra={})=>({field:name,type,schema:{is_nullable:false,...extra},meta:{interface:type==='timestamp'?'datetime':'input',readonly:true,hidden:false,required:true}});
const editionField=unique=>({...field(relation,'integer',{is_unique:unique}),meta:{interface:'select-dropdown-m2o',special:['m2o'],readonly:true,hidden:false,required:true,options:{template:'Edition {{edition_number}} — {{edition_quantity}} copies'}}});
const specs=[
 {collection:'Micro_Inventory',note:'Read-only projection of the reconciled commercial album inventory. Not an allocation authority.',fields:[
  editionField(true),field('edition_quantity','integer'),field('available_copies','integer'),field('reserved_copies','integer'),field('issued_copies','integer'),field('held_copies','integer'),field('as_of','timestamp')
 ]},
 {collection:'Micro_Copy_Log',note:'Read-only projection of verified album copy movements. Not a copy generator.',fields:[
  editionField(false),field('event_ref','string',{is_unique:true}),field('copy_number','integer'),field('event_type','string'),field('source_channel','string'),field('recorded_at','timestamp')
 ]}
];
export async function installMicroAccountingCollections(api,{apply=false}={}){
 const collections=await api('/collections');
 if(!collections.some(x=>x.collection===edition))throw Error('EDITION_MICRO_REQUIRED');
 const editionFields=await api('/fields/'+edition);
 if(!['album_campaign','edition_number','edition_quantity','first_copy_number','last_copy_number'].every(key=>editionFields.some(f=>f.field===key)))throw Error('EDITION_MICRO_SCHEMA_INCOMPLETE');
 const relations=await api('/relations');
 const plan=[];
 for(const spec of specs){
  const exists=collections.some(x=>x.collection===spec.collection);
  const existing=exists?await api('/fields/'+spec.collection):[];
  if(exists&&(!(existing.some(f=>f.field==='id'&&f.type==='uuid'))||existing.some(f=>f.field!=='id'&&!spec.fields.some(s=>s.field===f.field))))throw Error('COLLECTION_CONFLICT:'+spec.collection);
  for(const f of spec.fields){
   const old=existing.find(x=>x.field===f.field);
   if(old&&(old.type!==f.type||old.meta?.readonly!==true||old.meta?.hidden!==false||old.schema?.is_nullable!==false||(f.schema.is_unique===true&&old.schema?.is_unique!==true)))throw Error('FIELD_CONFLICT:'+spec.collection+'.'+f.field);
  }
  const links=relations.filter(r=>r.collection===spec.collection&&r.field===relation);
  if(links.length>1||links.some(r=>r.related_collection!==edition))throw Error('RELATION_CONFLICT:'+spec.collection);
  plan.push({spec,exists,missing:spec.fields.filter(f=>!existing.some(x=>x.field===f.field)),relationMissing:!links.length});
 }
 if(apply){
  for(const {spec,exists,missing,relationMissing} of plan){
   if(!exists)await api('/collections','POST',{collection:spec.collection,meta:{note:spec.note},schema:{},fields:[{field:'id',type:'uuid',schema:{is_primary_key:true},meta:{special:['uuid'],hidden:true,readonly:true}}]});
   for(const f of missing)await api('/fields/'+spec.collection,'POST',f);
   if(relationMissing)await api('/relations','POST',{collection:spec.collection,field:relation,related_collection:edition,schema:{on_delete:'RESTRICT'}});
   const actual=await api('/fields/'+spec.collection);
   if(spec.fields.some(f=>!actual.some(x=>x.field===f.field&&x.type===f.type&&x.meta?.readonly===true&&x.meta?.hidden===false&&x.schema?.is_nullable===false&&(f.schema.is_unique!==true||x.schema?.is_unique===true))))throw Error('FIELD_READBACK_FAILED:'+spec.collection);
  }
  const actual=await api('/relations');
  if(specs.some(s=>!actual.some(r=>r.collection===s.collection&&r.field===relation&&r.related_collection===edition)))throw Error('RELATION_READBACK_FAILED');
 }
 return {apply,verified:apply,collections:plan.map(p=>({name:p.spec.collection,exists:p.exists,missing:p.missing.map(f=>f.field),relationMissing:p.relationMissing})),inventoryChanged:false,balancesInitialized:false,allocationChanged:false,manifestChanged:false,mysteryChanged:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const apply=process.argv.includes('--apply');
 if(apply&&process.env.AJINE_CONFIRM_MICRO_ACCOUNTING!=='YES')throw Error('AJINE_CONFIRM_MICRO_ACCOUNTING=YES required');
 const token=process.env.AJINE_DIRECTUS_TOKEN;
 if(!token)throw Error('AJINE_DIRECTUS_TOKEN required');
 const api=async(path,method='GET',body)=>{
  const res=await fetch('https://directus-on-nft.onrender.com'+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(!res.ok)throw Error(method+' '+path+' HTTP '+res.status);
  return res.status===204?null:(await res.json()).data;
 };
 console.log(JSON.stringify(await installMicroAccountingCollections(api,{apply}),null,2));
}
