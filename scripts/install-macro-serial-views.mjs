import pg from 'pg';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_MACRO_SERIAL_VIEWS!=='YES'))throw Error('MACRO_SERIAL_VIEWS_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const collection='AJINE_Master_Releases';
const fields=['character.master_collection.collection_name','character.character_name','rarity_tier','lifetime_max_supply','release_code','collection_serial_first','collection_serial_last','collection_serial_count'];
const query={tabular:{fields,sort:['-character.master_collection.collection_code','release_code'],page:1,limit:100}};
const known={'STREET-PHARAOHS':'Collection 1 — Street Pharaohs','SANDBOX-PHARAOHS':'Collection 2 — Sandbox Pharaohs'};
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const {rows:rel}=await db.query(`SELECT many_collection,many_field,one_collection FROM public.directus_relations
 WHERE (many_collection='AJINE_Master_Releases' AND many_field='character' AND one_collection='AJINE_Characters')
 OR (many_collection='AJINE_Characters' AND many_field='master_collection' AND one_collection='AJINE_Master_Collections')`);
 if(rel.length!==2)throw Error('MASTER_COLLECTION_RELATIONS_REQUIRED');
 const {rows:groups}=await db.query(`SELECT c.collection_code,c.collection_name,count(r.id)::int AS release_count,coalesce(sum(r.lifetime_max_supply),0)::bigint AS quantity
 FROM public."AJINE_Master_Collections" c JOIN public."AJINE_Characters" ch ON ch.master_collection=c.id
 JOIN public."AJINE_Master_Releases" r ON r.character=ch.id
 GROUP BY c.id,c.collection_code,c.collection_name ORDER BY c.collection_code DESC`);
 const total=(await db.query('SELECT count(*)::int AS n FROM public."AJINE_Master_Releases"')).rows[0].n;
 if(!groups.length||groups.reduce((n,r)=>n+r.release_count,0)!==total||groups.some(r=>!r.collection_code||!r.collection_name))throw Error('MASTER_RELEASE_PARTITION_INCOMPLETE');
 const views=groups.map(r=>({...r,bookmark:known[r.collection_code]||'Collection — '+r.collection_name,filter:{character:{master_collection:{collection_code:{_eq:r.collection_code}}}}}));
 if(new Set(views.map(v=>v.bookmark)).size!==views.length)throw Error('BOOKMARK_NAME_CONFLICT');
 if(apply){
  await db.query("SELECT pg_advisory_xact_lock(hashtext('ajine:macro-serial-views'))");
  // Only change unconfigured defaults; never overwrite a saved custom layout or filter.
  await db.query(`UPDATE public.directus_presets SET layout='tabular',
   layout_query=(coalesce(layout_query::jsonb,'{}'::jsonb)||jsonb_build_object('tabular',
    coalesce(layout_query::jsonb->'tabular','{}'::jsonb)||($2::jsonb->'tabular')))::json
   WHERE collection=$1 AND bookmark IS NULL AND (layout IS NULL OR layout='tabular')
   AND (layout_query::jsonb#>'{tabular,fields}' IS NULL OR layout_query::jsonb#>'{tabular,fields}' IN ('null'::jsonb,'[]'::jsonb))`,[collection,JSON.stringify(query)]);
  await db.query(`INSERT INTO public.directus_presets(collection,layout,layout_query)
   SELECT $1::varchar,'tabular',$2::json WHERE NOT EXISTS(SELECT 1 FROM public.directus_presets
   WHERE collection=$1::varchar AND bookmark IS NULL AND "user" IS NULL AND role IS NULL)`,[collection,JSON.stringify(query)]);
  for(const v of views){
   const filter=JSON.stringify(v.filter);
   const prior=(await db.query(`SELECT id,filter::jsonb=$3::jsonb AS matching FROM public.directus_presets
    WHERE collection=$1 AND bookmark=$2 AND "user" IS NULL AND role IS NULL`,[collection,v.bookmark,filter])).rows;
   if(prior.length>1||prior.some(p=>p.matching!==true))throw Error('BOOKMARK_CONFLICT:'+v.bookmark);
   if(!prior.length)await db.query(`INSERT INTO public.directus_presets(collection,bookmark,layout,layout_query,filter,icon)
    VALUES($1,$2,'tabular',$3::json,$4::json,'folder_open')`,[collection,v.bookmark,JSON.stringify(query),filter]);
   const verified=(await db.query(`SELECT count(*)::int AS n FROM public.directus_presets
    WHERE collection=$1 AND bookmark=$2 AND "user" IS NULL AND role IS NULL
    AND filter::jsonb=$3::jsonb`,[collection,v.bookmark,filter])).rows[0].n;
   if(verified!==1)throw Error('BOOKMARK_READBACK_FAILED:'+v.bookmark);
  }
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,verified:true,collection,releaseCount:total,views:views.map(({collection_code,bookmark,release_count,quantity})=>({collection_code,bookmark,release_count,quantity})),inventoryChanged:false,serialsChanged:false,relationshipsChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
