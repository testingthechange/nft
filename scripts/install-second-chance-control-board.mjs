// Schema only. No allocation, permissions, or existing collection changes.
const token = process.env.AJINE_DIRECTUS_TOKEN;
if (!token) throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
const base = 'https://directus-on-nft.onrender.com';
const collection = 'AJINE_Second_Chance_Generator';
const apply = process.argv.includes('--apply');
async function request(path, method='GET', body) {
  const r = await fetch(base+path, {method, headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}, redirect:'error', signal:AbortSignal.timeout(20000), ...(body ? {body:JSON.stringify(body)} : {})});
  if (!r.ok) throw Error(method+' '+path+' '+r.status);
  return (await r.json()).data;
}
const fields = [
  {field:'enabled',type:'boolean',schema:{default_value:false,is_nullable:false},meta:{interface:'boolean',note:'Disabled until all distribution stages are verified.'}},
  {field:'distribution_percentage',type:'decimal',schema:{default_value:0,is_nullable:false,numeric_precision:5,numeric_scale:2},meta:{interface:'input',options:{min:0,max:100,step:0.01},note:'Percentage of eligible customers, not a rarity probability.'}},
  {field:'inventory_source',type:'string',schema:{default_value:'global_macro_universe',is_nullable:false},meta:{interface:'input',readonly:true}},
  {field:'maximum_extra_cards_per_album',type:'integer',schema:{default_value:1,is_nullable:false},meta:{interface:'input',readonly:true}},
  {field:'total_distributed',type:'integer',schema:{default_value:0,is_nullable:false},meta:{interface:'input',readonly:true,note:'Placeholder until connected to confirmed distribution ledger.'}}
];
const exists = (await request('/collections')).some(c=>c.collection===collection);
if (apply && !exists) await request('/collections','POST',{collection,meta:{singleton:true,icon:'casino',note:'Second Chance Generator — configuration only'},schema:{},fields:[{field:'id',type:'integer',schema:{is_primary_key:true,has_auto_increment:true},meta:{hidden:true}}]});
const path='/fields/'+collection;
const existing = exists || apply ? await request(path) : [];
for (const f of fields) {
  const old=existing.find(x=>x.field===f.field);
  if(old && old.type!==f.type) throw Error('FIELD_TYPE_CONFLICT '+f.field);
  if(apply && !old) await request(path,'POST',f);
}
if(apply){
  const actual=await request(path);
  if(fields.some(f=>!actual.some(x=>x.field===f.field && x.type===f.type))) throw Error('SCHEMA_VERIFY_FAILED');
}
console.log(JSON.stringify({collection,apply,missing:fields.filter(f=>!existing.some(x=>x.field===f.field)).map(f=>f.field),schemaVerified:apply,liveDistributionChanged:false}));
