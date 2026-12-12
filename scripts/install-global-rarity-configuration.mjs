// Stage 6A: Directus-only schema installer; never seeds unapproved rarity odds.
// DRY RUN by default. --apply requires explicit confirmation, creates schema only.
const origin='https://directus-on-nft.onrender.com';
const collection='AJINE_Global_Rarity_Configuration';
const token=process.env.AJINE_DIRECTUS_TOKEN;
const apply=process.argv.includes('--apply');
if (!token) throw Error('DIRECTUS_TOKEN_REQUIRED');

async function api(path,method='GET',body) {
  const res=await fetch(origin+path,{
    method,redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  if (!res.ok) throw Error(method+' '+path+' HTTP '+res.status);
  return res.status===204?null:(await res.json()).data;
}
const choices=values=>({
  interface:'select-dropdown',options:{
    choices:values.map(value=>({text:value,value}))
  }
});
const fields=[
  {field:'tier_code',type:'string',schema:{is_unique:true,is_nullable:false},meta:{required:true}},
  {field:'tier_name',type:'string',schema:{is_nullable:false},meta:{required:true}},
  // Decimal text prevents integer float rounding at storage for extreme rarity.
  // Reader parses using Number only after strict validation.
  {field:'target_probability',type:'string',schema:{is_nullable:true},meta:{note:'Decimal fraction 0..1; leave unset until approved. Example 0.000001.'}},
  {field:'sort',type:'integer'},
  {field:'reference_universe',type:'integer',schema:{default_value:20000000,is_nullable:false},
    meta:{readonly:true,note:'Global calibration: fixed 20,000,000. Not a supply cap.'}},
  {field:'status',type:'string',schema:{default_value:'draft',is_nullable:false},
    meta:choices(['draft','approved','retired'])},
  {field:'notes',type:'text'}
];
const collections=await api('/collections');
const exists=collections.some(c=>c.collection===collection);
const existing=exists?await api('/fields/'+collection):[];
for(const field of fields){
  const found=existing.find(x=>x.field===field.field);
  if(found&&found.type!==field.type)throw Error('FIELD_TYPE_MISMATCH '+field.field);
}
const missing=fields.filter(f=>!existing.some(x=>x.field===f.field));
console.log(JSON.stringify({
  collection,apply,exists,missing:missing.map(x=>x.field),
  recordsCreated:0,targetsApproved:false,distributionActive:false
},null,2));
if(apply){
  if(process.env.AJINE_CONFIRM_RARITY_CONFIGURATION_INSTALL!=='YES')
    throw Error('AJINE_CONFIRM_RARITY_CONFIGURATION_INSTALL=YES_REQUIRED');
  if(!exists)await api('/collections','POST',{
    collection,meta:{note:'Global rarity tier targets; approval required before use.'},
    schema:{},fields:[{
      field:'id',type:'uuid',schema:{is_primary_key:true},
      meta:{special:['uuid'],hidden:true}
    }]
  });
  for(const field of missing)await api('/fields/'+collection,'POST',field);
  const actual=await api('/fields/'+collection);
  if(fields.some(f=>!actual.some(x=>x.field===f.field&&x.type===f.type)))
    throw Error('RARITY_CONFIGURATION_SCHEMA_READBACK_FAILED');
  console.log('PASS: Global Rarity Configuration schema installed; no targets created');
}
