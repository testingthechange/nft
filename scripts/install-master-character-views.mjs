import pg from 'pg';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_MASTER_CHARACTER_VIEWS!=='YES'))throw Error('MASTER_CHARACTER_VIEWS_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const collection='AJINE_Characters';
const known={'STREET-PHARAOHS':'Collection 1 — Street Pharaohs','SANDBOX-PHARAOHS':'Collection 2 — Sandbox Pharaohs'};
const fields=['character_code','character_name','rarity_tier','artwork','custom_back_artwork','status'];
const query={tabular:{fields,sort:['character_code'],page:1,limit:100}};
const masterQuery={tabular:{...query.tabular,fields:['master_collection.collection_name',...fields],sort:['master_collection.collection_code','character_code']}};
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply)await db.query("SELECT pg_advisory_xact_lock(hashtext('ajine:master-character-views'))");
 const {rows:rel}=await db.query(`SELECT many_field,one_collection FROM public.directus_relations WHERE many_collection=$1
 AND ((many_field='master_collection' AND one_collection='AJINE_Master_Collections') OR (many_field IN ('artwork','custom_back_artwork') AND one_collection='directus_files'))`,[collection]);
 if(rel.length!==3)throw Error('MASTER_CHARACTER_ARTWORK_OR_COLLECTION_RELATIONS_REQUIRED');
 const {rows:art}=await db.query(`SELECT field,interface,hidden,readonly FROM public.directus_fields WHERE collection=$1 AND field IN ('artwork','custom_back_artwork')`,[collection]);
 if(art.length!==2||art.some(x=>x.hidden!==false||x.readonly!==false||!['file','file-image'].includes(x.interface)))throw Error('MASTER_CHARACTER_ARTWORK_FIELDS_NOT_EDITABLE');
 const {rows:groups}=await db.query(`SELECT c.collection_code,c.collection_name,count(ch.id)::int AS character_count
 FROM public."AJINE_Master_Collections" c LEFT JOIN public."AJINE_Characters" ch ON ch.master_collection=c.id
 GROUP BY c.id,c.collection_code,c.collection_name ORDER BY c.collection_code`);
 const total=(await db.query('SELECT count(*)::int AS n FROM public."AJINE_Characters"')).rows[0].n;
 if(!groups.length||groups.reduce((n,r)=>n+r.character_count,0)!==total||groups.some(r=>!r.collection_code||!r.collection_name)||new Set(groups.map(r=>r.collection_code)).size!==groups.length)throw Error('MASTER_CHARACTER_PARTITION_INCOMPLETE');
 const views=groups.map(r=>({...r,bookmark:known[r.collection_code]||'Collection — '+r.collection_name+' ('+r.collection_code+')',filter:{master_collection:{collection_code:{_eq:r.collection_code}}}}));
 if(new Set(views.map(v=>v.bookmark)).size!==views.length)throw Error('MASTER_CHARACTER_BOOKMARK_NAME_CONFLICT');
 if(apply){
  // Keep existing customized user layouts. Only initialize empty defaults.
  await db.query(`UPDATE public.directus_presets SET layout='tabular',
   layout_query=(coalesce(layout_query::jsonb,'{}'::jsonb)||jsonb_build_object('tabular',
    coalesce(layout_query::jsonb->'tabular','{}'::jsonb)||($2::jsonb->'tabular')))::json
   WHERE collection=$1 AND bookmark IS NULL AND (layout IS NULL OR layout='tabular')
   AND (layout_query::jsonb#>'{tabular,fields}' IS NULL OR layout_query::jsonb#>'{tabular,fields}' IN ('null'::jsonb,'[]'::jsonb))`,[collection,JSON.stringify(masterQuery)]);
  await db.query(`INSERT INTO public.directus_presets(collection,layout,layout_query)
   SELECT $1::varchar,'tabular',$2::json WHERE NOT EXISTS(SELECT 1 FROM public.directus_presets
   WHERE collection=$1::varchar AND bookmark IS NULL AND "user" IS NULL AND role IS NULL)`,[collection,JSON.stringify(masterQuery)]);
  for(const v of views){
   const filter=JSON.stringify(v.filter);
   const prior=(await db.query(`SELECT id,filter::jsonb=$3::jsonb AS matching FROM public.directus_presets
    WHERE collection=$1 AND bookmark=$2 AND "user" IS NULL AND role IS NULL`,[collection,v.bookmark,filter])).rows;
   if(prior.length>1||prior.some(p=>p.matching!==true))throw Error('MASTER_CHARACTER_BOOKMARK_CONFLICT:'+v.bookmark);
   if(!prior.length)await db.query(`INSERT INTO public.directus_presets(collection,bookmark,layout,layout_query,filter,icon)
    VALUES($1,$2,'tabular',$3::json,$4::json,'folder_open')`,[collection,v.bookmark,JSON.stringify(query),filter]);
   const verified=(await db.query(`SELECT count(*)::int AS n FROM public.directus_presets
    WHERE collection=$1 AND bookmark=$2 AND "user" IS NULL AND role IS NULL
    AND filter::jsonb=$3::jsonb`,[collection,v.bookmark,filter])).rows[0].n;
   if(verified!==1)throw Error('MASTER_CHARACTER_BOOKMARK_READBACK_FAILED:'+v.bookmark);
  }
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,verified:true,collection,characterCount:total,views:views.map(({collection_code,bookmark,character_count})=>({collection_code,bookmark,character_count})),artworkFieldsVerified:true,charactersChanged:false,inventoryChanged:false,relationshipsChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
