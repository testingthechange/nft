// Micro accounting report schema. No balances, journal entries, allocation or mint writes.
import {pathToFileURL} from 'node:url';
const edition='Edition_Micro',journal='Micro_Journal',ledger='Micro_Ledger';
const scalar=(field,type,{unique=false,note,nullable=false}={})=>({field,type,schema:{is_nullable:nullable,...(unique?{is_unique:true}:{})},meta:{interface:type==='timestamp'?'datetime':'input',readonly:true,hidden:false,required:!nullable,...(note?{note}:{})}});
const link=(field,type,template)=>({...scalar(field,type),meta:{interface:'select-dropdown-m2o',special:['m2o'],options:{template},readonly:true,hidden:false,required:true}});
const editionLink=()=>link('album_edition','integer','Edition {{edition_number}}');
const specs=[
 {collection:journal,note:'Private Micro journal projection: verified inventory events, not an allocation authority.',fields:[
  editionLink(),scalar('event_ref','string',{unique:true}),scalar('event_type','string'),scalar('source_channel','string'),scalar('quantity','integer'),scalar('source_reference','string'),scalar('recorded_at','timestamp')
 ],relations:[{field:'album_edition',related_collection:edition}]},
 {collection:ledger,note:'Private Micro ledger projection: journal-linked accounting postings, not an allocation authority.',fields:[
  editionLink(),link('journal_entry','uuid','{{event_ref}}'),scalar('posting_ref','string',{unique:true}),scalar('account','string'),
  scalar('debit_units','integer'),scalar('credit_units','integer'),scalar('balance_after','integer'),scalar('recorded_at','timestamp')
 ],relations:[{field:'album_edition',related_collection:edition},{field:'journal_entry',related_collection:journal}]}
];
const baseCollections=[edition,'Micro_Inventory','Micro_Copy_Log'];
export async function installMicroJournalLedger(api,{apply=false}={}){
 const collections=await api('/collections');
 if(baseCollections.some(name=>!collections.some(c=>c.collection===name)))throw Error('MICRO_FOUNDATION_REQUIRED');
 const allRelations=await api('/relations');
 if(baseCollections.slice(1).some(name=>!allRelations.some(r=>r.collection===name&&r.field==='album_edition'&&r.related_collection===edition)))throw Error('MICRO_EDITION_LINK_REQUIRED');
 const plans=[];
 const consistent=(actual,expected)=>actual.type===expected.type&&actual.meta?.readonly===true&&actual.meta?.hidden===false&&actual.schema?.is_nullable===expected.schema.is_nullable&&(!expected.schema.is_unique||actual.schema?.is_unique===true);
 for(const spec of specs){
  const exists=collections.some(c=>c.collection===spec.collection);
  const fields=exists?await api('/fields/'+spec.collection):[];
  if(exists&&(!fields.some(f=>f.field==='id'&&f.type==='uuid')||fields.some(f=>f.field!=='id'&&!spec.fields.some(s=>s.field===f.field))))throw Error('COLLECTION_CONFLICT:'+spec.collection);
  for(const f of spec.fields){
   const old=fields.find(x=>x.field===f.field);
   if(old&&!consistent(old,f))throw Error('FIELD_CONFLICT:'+spec.collection+'.'+f.field);
  }
  const missingLinks=spec.relations.filter(rel=>{
   const existing=allRelations.filter(r=>r.collection===spec.collection&&r.field===rel.field);
   if(existing.length>1||existing.some(r=>r.related_collection!==rel.related_collection))throw Error('RELATION_CONFLICT:'+spec.collection+'.'+rel.field);
   return existing.length===0;
  });
  plans.push({spec,exists,missing:spec.fields.filter(f=>!fields.some(x=>x.field===f.field)),missingLinks});
 }
 if(apply){
  for(const {spec,exists,missing,missingLinks} of plans){
   if(!exists)await api('/collections','POST',{collection:spec.collection,schema:{},meta:{note:spec.note},fields:[{field:'id',type:'uuid',schema:{is_primary_key:true},meta:{special:['uuid'],hidden:true,readonly:true}}]});
   for(const f of missing)await api('/fields/'+spec.collection,'POST',f);
   for(const rel of missingLinks)await api('/relations','POST',{collection:spec.collection,...rel,schema:{on_delete:'RESTRICT'}});
   const actual=await api('/fields/'+spec.collection);
   if(spec.fields.some(f=>!actual.some(x=>x.field===f.field&&consistent(x,f))))throw Error('FIELD_READBACK_FAILED:'+spec.collection);
  }
  const relations=await api('/relations');
  if(specs.some(s=>s.relations.some(rel=>!relations.some(r=>r.collection===s.collection&&r.field===rel.field&&r.related_collection===rel.related_collection))))throw Error('RELATION_READBACK_FAILED');
 }
 return {apply,verified:apply,collections:plans.map(p=>({name:p.spec.collection,missingFields:p.missing.map(f=>f.field),missingRelations:p.missingLinks.map(r=>r.field)})),inventoryChanged:false,balancesInitialized:false,journalEntriesCreated:false,allocationChanged:false,manifestChanged:false,mysteryChanged:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const apply=process.argv.includes('--apply');
 if(apply&&process.env.AJINE_CONFIRM_MICRO_JOURNAL_LEDGER!=='YES')throw Error('AJINE_CONFIRM_MICRO_JOURNAL_LEDGER=YES required');
 const token=process.env.AJINE_DIRECTUS_TOKEN;
 if(!token)throw Error('AJINE_DIRECTUS_TOKEN required');
 const api=async(path,method='GET',body)=>{
  const res=await fetch('https://directus-on-nft.onrender.com'+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(!res.ok)throw Error(method+' '+path+' HTTP '+res.status);
  return res.status===204?null:(await res.json()).data;
 };
 console.log(JSON.stringify(await installMicroJournalLedger(api,{apply}),null,2));
}
