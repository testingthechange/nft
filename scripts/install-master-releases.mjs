const origin = 'https://directus-on-nft.onrender.com';
const collection = 'AJINE_Master_Releases';
const token = process.env.AJINE_DIRECTUS_TOKEN;
const apply = process.argv.includes('--apply');

if (!token) throw Error('DIRECTUS_TOKEN_REQUIRED');

async function api(path, method='GET', body) {
  const res = await fetch(origin+path,{
    method,
    redirect:'error',
    signal:AbortSignal.timeout(20000),
    headers:{
      Authorization:'Bearer '+token,
      'Content-Type':'application/json'
    },
    ...(body ? {body:JSON.stringify(body)} : {})
  });

  if (!res.ok)
    throw Error(method+' '+path+' HTTP '+res.status);

  return res.status===204
    ? null : (await res.json()).data;
}

const choices = values => ({
  interface:'select-dropdown',
  options:{
    choices:values.map(value=>({text:value,value}))
  }
});

const fields = [
  {
    field:'release_code',type:'string',
    schema:{is_unique:true,is_nullable:false},
    meta:{required:true}
  },
  {
    field:'release_name',type:'string',
    schema:{is_nullable:false},
    meta:{required:true}
  },
  {
    field:'character',type:'integer',
    schema:{is_nullable:false},
    meta:{interface:'select-dropdown-m2o',required:true}
  },
  {
    field:'release_type',type:'string',
    schema:{default_value:'original'},
    meta:choices(['original','variant','collaboration'])
  },
  {field:'collaboration_brand',type:'string'},
  {field:'description',type:'text'},
  {field:'rarity_tier',type:'string'},
  {
    field:'lifetime_max_supply',type:'integer',
    schema:{is_nullable:false},
    meta:{required:true}
  },
  {
    field:'distribution_weight',type:'integer',
    schema:{default_value:0}
  },
  {
    field:'artwork',type:'uuid',
    meta:{interface:'file-image',special:['file']}
  },
  {field:'activation_at',type:'timestamp'},
  {field:'deactivation_at',type:'timestamp'},
  {
    field:'album_scope',type:'string',
    schema:{default_value:'restricted'},
    meta:choices(['all','restricted'])
  },
  {
    field:'eligible_album_ids',type:'json',
    meta:{interface:'input-code'}
  },
  {
    field:'status',type:'string',
    schema:{default_value:'draft'},
    meta:choices(['draft','active','paused','retired'])
  },
  {
    field:'distribution_enabled',type:'boolean',
    schema:{default_value:false},
    meta:{interface:'boolean'}
  }
];

const links = [
  ['character','AJINE_Characters'],
  ['artwork','directus_files']
];

const collections = await api('/collections');

if (!['AJINE_Master_Collections','AJINE_Characters']
  .every(name=>collections.some(c=>c.collection===name)))
  throw Error('MASTER_REGISTRY_MISSING');

const exists = collections.some(
  c=>c.collection===collection
);

const existing = exists
  ? await api('/fields/'+collection) : [];

for (const field of fields) {
  const current = existing.find(f=>f.field===field.field);
  if (current && current.type!==field.type)
    throw Error('FIELD_TYPE_MISMATCH '+field.field);
}

const missing = fields.filter(f=>
  !existing.some(x=>x.field===f.field)
);

const relations = await api('/relations');

for (const [field,target] of links) {
  const relation = relations.find(r=>
    r.collection===collection && r.field===field
  );

  if (relation && relation.related_collection!==target)
    throw Error('RELATION_MISMATCH '+field);
}

console.log(JSON.stringify({
  collection,
  apply,
  exists,
  missing:missing.map(f=>f.field),
  recordsCreated:0,
  distributionActive:false
},null,2));

if (apply) {
  if (!exists) await api('/collections','POST',{
    collection,
    meta:{note:'Master Mystery Release Configuration'},
    schema:{},
    fields:[{
      field:'id',type:'uuid',
      schema:{is_primary_key:true},
      meta:{special:['uuid'],hidden:true}
    }]
  });

  for (const field of missing)
    await api('/fields/'+collection,'POST',field);

  for (const [field,target] of links) {
    if (!relations.some(r=>
      r.collection===collection && r.field===field
    )) await api('/relations','POST',{
      collection,
      field,
      related_collection:target
    });
  }

  const actual = await api('/fields/'+collection);
  const actualRelations = await api('/relations');

  if (fields.some(f=>!actual.some(x=>
    x.field===f.field && x.type===f.type
  ))) throw Error('SCHEMA_READBACK_FAILED');

  if (links.some(([field,target])=>
    !actualRelations.some(r=>
      r.collection===collection &&
      r.field===field &&
      r.related_collection===target
    )
  )) throw Error('RELATION_READBACK_FAILED');

  console.log('PASS: Master Release Registry installed');
}
