const origin = 'https://directus-on-nft.onrender.com';
const collection = 'AJINE_Master_Collections';
const token = process.env.AJINE_DIRECTUS_TOKEN;
const apply = process.argv.includes('--apply');

if (!token) throw Error('AJINE_DIRECTUS_TOKEN required');

async function api(path, method = 'GET', body) {
  const res = await fetch(origin + path, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    ...(body ? {body: JSON.stringify(body)} : {})
  });
  if (!res.ok) throw Error(method + ' ' + path + ' HTTP ' + res.status);
  return res.status === 204 ? null : (await res.json()).data;
}

const fields = [
  {field:'collection_code',type:'string',
   schema:{is_unique:true,is_nullable:false},
   meta:{required:true}},
  {field:'collection_name',type:'string',
   schema:{is_nullable:false},meta:{required:true}},
  {field:'brand',type:'string'},
  {field:'description',type:'text'},
  {field:'artwork',type:'uuid',
   meta:{interface:'file-image',special:['file']}},
  {field:'activation_at',type:'timestamp'},
  {field:'status',type:'string',
   schema:{default_value:'draft'},
   meta:{interface:'select-dropdown',options:{
     choices:['draft','active','archived'].map(value=>({text:value,value}))
   }}},
  {field:'distribution_enabled',type:'boolean',
   schema:{default_value:false},
   meta:{interface:'boolean'}}
];

const exists = (await api('/collections'))
  .some(c => c.collection === collection);

const existing = exists
  ? await api('/fields/' + collection) : [];

const missing = fields.filter(f =>
  !existing.some(x => x.field === f.field));

console.log(JSON.stringify({
  collection, apply, exists,
  missing: missing.map(f => f.field)
}, null, 2));

if (apply) {
  if (!exists) await api('/collections','POST',{
    collection,
    meta:{note:'Master Mystery Collections'},
    schema:{},
    fields:[{field:'id',type:'uuid',
      schema:{is_primary_key:true},
      meta:{special:['uuid'],hidden:true}}]
  });

  for (const field of missing)
    await api('/fields/'+collection,'POST',field);

  const relations = await api('/relations');
  const artwork = relations.find(r =>
    r.collection === collection && r.field === 'artwork');

  if (artwork && artwork.related_collection !== 'directus_files')
    throw Error('ARTWORK_RELATION_MISMATCH');

  if (!artwork) await api('/relations','POST',{
    collection,field:'artwork',
    related_collection:'directus_files'
  });

  const actual = await api('/fields/'+collection);

  if (fields.some(f => !actual.some(x =>
    x.field === f.field && x.type === f.type)))
    throw Error('SCHEMA_READBACK_FAILED');

  console.log('PASS: Master Collections schema installed');
}
