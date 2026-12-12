// Draft-only Directus registry; inventory accounting stays in the PostgreSQL ledger.
import {validateEdition} from '../server/macroEditionOne.mjs';
const base='https://directus-on-nft.onrender.com';
const token=process.env.AJINE_DIRECTUS_TOKEN;
const apply=process.argv.includes('--apply');
const editionCollection='AJINE_Macro_Editions';
const budgetCollection='AJINE_Macro_Rarity_Budgets';
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
async function req(path,method='GET',body){
 const response=await fetch(base+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!response.ok)throw Error(method+' '+path+' '+response.status);
 const result=await response.json();
 return result.data;
}
const e=validateEdition();
const collections=await req('/collections');
if(apply&&process.env.AJINE_CONFIRM_MACRO_EDITION_INSTALL!=='YES')throw Error('AJINE_CONFIRM_MACRO_EDITION_INSTALL=YES_REQUIRED');
const definitions=[
 {name:editionCollection,fields:[
  ['edition_code','string',{max_length:100,is_nullable:false,is_unique:true}],
  ['edition_name','string',{max_length:200,is_nullable:false}],
  ['lifetime_max_supply','bigInteger',{is_nullable:false}],
  ['character_slots','integer',{is_nullable:false}],
  ['distribution_enabled','boolean',{is_nullable:false,default_value:false}],
  ['status','string',{is_nullable:false,default_value:'draft'}]
 ]},
 {name:budgetCollection,fields:[
  ['budget_code','string',{max_length:120,is_nullable:false,is_unique:true}],
  ['edition_code','string',{max_length:100,is_nullable:false}],
  ['rarity_tier','string',{max_length:100,is_nullable:false}],
  ['lifetime_max_supply','bigInteger',{is_nullable:false}],
  ['character_slots','integer',{is_nullable:false}],
  ['status','string',{is_nullable:false,default_value:'draft'}]
 ]}
];
for(const def of definitions){
 let exists=collections.some(x=>x.collection===def.name);
 if(apply&&!exists){
  await req('/collections','POST',{collection:def.name,meta:{singleton:false,note:'Global Macro edition planning; not a distributable supply ledger.'},schema:{},fields:[{field:'id',type:'integer',schema:{is_primary_key:true,has_auto_increment:true},meta:{hidden:true}}]});
  exists=true;
 }
 const fields=exists?await req('/fields/'+def.name):[];
 for(const [field,type,schema] of def.fields){
  const prior=fields.find(x=>x.field===field);
  if(prior&&(prior.type!==type||prior.schema?.is_nullable!==schema.is_nullable||(schema.is_unique&&!prior.schema?.is_unique)))throw Error('FIELD_SCHEMA_CONFLICT '+def.name+'.'+field);
  if(apply&&!prior)await req('/fields/'+def.name,'POST',{field,type,schema,meta:{}});
 }
}
const expectedEdition={edition_code:e.editionCode,edition_name:'Global Macro Edition I',lifetime_max_supply:e.total,character_slots:e.characterCount,distribution_enabled:false,status:'draft'};
const budgets=e.tiers.map(t=>({budget_code:e.editionCode+':'+t.rarity.toUpperCase().replaceAll(' ','-'),edition_code:e.editionCode,rarity_tier:t.rarity,lifetime_max_supply:t.capacity,character_slots:t.characters,status:'draft'}));
async function reconcile(collection,key,row){
 const existing=await req('/items/'+collection+'?filter['+key+'][_eq]='+encodeURIComponent(row[key])+'&limit=2');
 if(existing.length>1)throw Error('DUPLICATE_REGISTRY '+row[key]);
 if(existing.length){
  const found=existing[0];
  for(const [name,value] of Object.entries(row))if(String(found[name])!==String(value))throw Error('REGISTRY_CONFLICT '+row[key]+'.'+name);
 }else if(apply){
  await req('/items/'+collection,'POST',row);
 }
}
const schemaReady=definitions.every(d=>collections.some(x=>x.collection===d.name));

if(apply||definitions.every(d=>collections.some(x=>x.collection===d.name))){
 await reconcile(editionCollection,'edition_code',expectedEdition);
 for(const budget of budgets)await reconcile(budgetCollection,'budget_code',budget);
}
console.log(JSON.stringify({edition:e.editionCode,apply,budgetRows:budgets.length,total:e.total,distributionActive:false,ledgerChanged:false,characterRecordsCreated:0,commonCharacters:e.commonCharacters}));
