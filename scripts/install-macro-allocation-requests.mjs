// Request board only; no inventory writes or distribution activation.
const base='https://directus-on-nft.onrender.com';
const token=process.env.AJINE_DIRECTUS_TOKEN;
const apply=process.argv.includes('--apply');
const collection='AJINE_Macro_Allocation_Requests';
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
if(apply&&process.env.AJINE_CONFIRM_MACRO_REQUEST_BOARD!=='YES')throw Error('AJINE_CONFIRM_MACRO_REQUEST_BOARD=YES_REQUIRED');
async function req(path,method='GET',body){
 const response=await fetch(base+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!response.ok)throw Error(method+' '+path+' '+response.status);
 return (await response.json()).data;
}
const fields=[
 ['request_code','string',{max_length:200,is_nullable:false,is_unique:true},{note:'Unique request identifier'}],
 ['collection_code','string',{max_length:200,is_nullable:false},{note:'Destination master collection code'}],
 ['edition_code','string',{max_length:100,is_nullable:false,default_value:'GLOBAL-MACRO-I'},{note:'Macro edition code'}],
 ['source_collection_code','string',{max_length:200,is_nullable:false},{note:'Approved root master collection code'}],
 ['rarity_tier','string',{max_length:100,is_nullable:false},{interface:'select-dropdown',options:{choices:['Mega Grail','Ultra Grail','Grail','Legendary','Ultra Rare','Medium Rare','Rare','Uncommon','Common'].map(value=>({text:value,value}))}}],
 ['requested_inventory_qty','bigInteger',{is_nullable:false},{note:'Requested units; validated by Macro before allocation'}],
 ['confirmed_inventory_qty','bigInteger',{is_nullable:false,default_value:0},{readonly:true,note:'Macro confirmation only; UI readonly is not an API permission boundary'}],
 ['allocation_status','string',{is_nullable:false,default_value:'draft'},{readonly:true,note:'Macro-controlled status; draft until backend is connected'}],
 ['macro_transfer_ref','string',{max_length:200,is_nullable:true},{readonly:true,note:'Macro ledger reference after confirmed transfer'}]
];
const collections=await req('/collections');
for(const name of ['AJINE_Master_Collections','AJINE_Macro_Editions','AJINE_Macro_Rarity_Budgets'])if(!collections.some(c=>c.collection===name))throw Error('MISSING_PREREQUISITE '+name);
let exists=collections.some(c=>c.collection===collection);
if(apply&&!exists){
 await req('/collections','POST',{collection,meta:{singleton:false,note:'Connect to Edition — draft allocation requests only. No inventory changes.',icon:'link'},schema:{},fields:[{field:'id',type:'integer',schema:{is_primary_key:true,has_auto_increment:true},meta:{hidden:true}}]});
 exists=true;
}
const existing=exists?await req('/fields/'+collection):[];
const missing=[];
for(const [field,type,schema,meta] of fields){
 const prior=existing.find(f=>f.field===field);
 if(prior&&(prior.type!==type||prior.schema?.is_nullable!==schema.is_nullable||(schema.is_unique&&!prior.schema?.is_unique)))throw Error('FIELD_SCHEMA_CONFLICT '+field);
 if(!prior){missing.push(field);if(apply)await req('/fields/'+collection,'POST',{field,type,schema,meta});}
}
if(apply){
 const actual=await req('/fields/'+collection);
 for(const [field,type,schema,meta] of fields){
 const f=actual.find(x=>x.field===field);
 if(!f||f.type!==type||f.schema?.is_nullable!==schema.is_nullable||(schema.is_unique&&!f.schema?.is_unique)||(meta.readonly&&!f.meta?.readonly))throw Error('READBACK_FAILED '+field);
 }
}
console.log(JSON.stringify({collection,apply,missing,schemaReady:apply||(exists&&missing.length===0),requestsCreated:0,inventoryChanged:false,distributionActive:false,backendConnected:false}));
