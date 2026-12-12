const origin = 'https://directus-on-nft.onrender.com';
const source = 'AJINE_Characters';
const target = 'AJINE_Master_Collections';
const field = 'master_collection';
const token = process.env.AJINE_DIRECTUS_TOKEN;
const apply = process.argv.includes('--apply');

if (!token) throw Error('DIRECTUS_TOKEN_REQUIRED');

async function api(path, method = 'GET', body) {
  const res = await fetch(origin + path, {
    method,
    redirect:'error',
    signal:AbortSignal.timeout(20000),
    headers:{
      Authorization:'Bearer '+token,
      'Content-Type':'application/json'
    },
    ...(body ? {body:JSON.stringify(body)} : {})
  });

  if (!res.ok) throw Error(method+' '+path+' HTTP '+res.status);
  return res.status === 204 ? null : (await res.json()).data;
}

const collections = await api('/collections');

if (![source,target].every(name =>
  collections.some(c => c.collection === name)))
  throw Error('REQUIRED_COLLECTION_MISSING');

const fields = await api('/fields/'+source);
const existing = fields.find(f => f.field === field);

if (existing && existing.type !== 'uuid')
  throw Error('EXISTING_FIELD_TYPE_MISMATCH');

const relations = await api('/relations');
const relation = relations.find(r =>
  r.collection === source && r.field === field);

if (relation && relation.related_collection !== target)
  throw Error('EXISTING_RELATION_MISMATCH');

const characters = await api(
  '/items/'+source+'?fields=id,character_code,status&limit=100'
);

const codes = Array.from(
  {length:12},
  (_,i) => 'AJINE-'+String(i+1).padStart(2,'0')
);

if (
  characters.length !== 12 ||
  codes.some(code => !characters.some(c => c.character_code === code))
) throw Error('LEGACY_CHARACTERS_MISMATCH');

console.log(JSON.stringify({
  source,
  target,
  field,
  apply,
  existingField:!!existing,
  existingRelation:!!relation,
  existingCharacters:characters.length,
  recordsUnchanged:true
},null,2));

if (apply) {
  if (!existing) {
    await api('/fields/'+source,'POST',{
      field,
      type:'uuid',
      schema:{is_nullable:true},
      meta:{
        interface:'select-dropdown-m2o',
        note:'Optional link to Master Mystery Collection'
      }
    });
  }

  if (!relation) {
    await api('/relations','POST',{
      collection:source,
      field,
      related_collection:target
    });
  }

  const updatedFields = await api('/fields/'+source);
  const updatedRelations = await api('/relations');

  if (
    updatedFields.find(f => f.field === field)?.type !== 'uuid' ||
    !updatedRelations.some(r =>
      r.collection === source &&
      r.field === field &&
      r.related_collection === target)
  ) throw Error('CHARACTER_LINK_READBACK_FAILED');

  console.log('PASS: Master Character relationship installed');
}
