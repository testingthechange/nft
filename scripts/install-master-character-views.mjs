import pg from 'pg';
import {isDeepStrictEqual} from 'node:util';
import {characterView, characterPageLayout, collectionCharacterOptions,releaseView,releasePageLayout,labelSerialQty} from '../server/masterCharacterPageLayout.mjs';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_MASTER_CHARACTER_VIEWS!=='YES'))throw Error('MASTER_CHARACTER_VIEWS_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const collection='AJINE_Characters';
const parent='AJINE_Master_Collections';
const json=JSON.stringify;

async function setPreset(prior,master,view,target=collection){
 const config=target===collection?characterPageLayout(prior,master):releasePageLayout(prior,master);
 let id=prior?.id;
 if(apply){
  if(id){
   await db.query('UPDATE public.directus_presets SET layout=$2,layout_query=$3::json,layout_options=$4::json WHERE id=$1',[id,config.layout,json(config.layout_query),json(config.layout_options)]);
  }else{
   id=(await db.query(`INSERT INTO public.directus_presets(collection,bookmark,layout,layout_query,layout_options,filter,icon)
     VALUES($1,$2,$3,$4::json,$5::json,$6::json,$7) RETURNING id`,
     [target,view?.bookmark??null,config.layout,json(config.layout_query),json(config.layout_options),view?json(view.filter):null,view?'folder_open':null])).rows[0].id;
  }
  const row=(await db.query('SELECT layout,layout_query,layout_options,filter,bookmark,collection FROM public.directus_presets WHERE id=$1',[id])).rows[0];
  if(!row||row.collection!==target||row.layout!==config.layout||!isDeepStrictEqual(row.layout_query,config.layout_query)||!isDeepStrictEqual(row.layout_options,config.layout_options)
   ||(view&&(!isDeepStrictEqual(row.filter,view.filter)||row.bookmark!==view.bookmark)))throw Error('MASTER_CHARACTER_PRESET_READBACK_FAILED:'+id);
 }
 return id??null;
}
const releaseCollection='AJINE_Master_Releases';
async function configureQuantityField(target,field,label,note,{derived=false,create=false}={}){
 const physical=(await db.query("SELECT data_type FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name=$2",[target,field])).rows;
 if(physical.length!==1||!['integer','bigint','text'].includes(physical[0].data_type))throw Error('SERIAL_QTY_PHYSICAL_FIELD_REQUIRED:'+target+'.'+field);
 const existing=(await db.query('SELECT id,translations,note,readonly FROM public.directus_fields WHERE collection=$1 AND field=$2',[target,field])).rows;
 if(existing.length>1||(!existing.length&&!create))throw Error('SERIAL_QTY_METADATA_CONFLICT:'+target+'.'+field);
 const translations=labelSerialQty(existing[0]?.translations,label);
 if(!apply)return;
 if(existing.length)await db.query('UPDATE public.directus_fields SET translations=$2::json,note=$3,hidden=false,readonly=$4 WHERE id=$1',[existing[0].id,json(translations),note,derived?true:existing[0].readonly]);
 else await db.query(`INSERT INTO public.directus_fields(collection,field,interface,readonly,hidden,required,sort,translations,note)
  VALUES($1::varchar,$2,'input',true,false,false,(SELECT coalesce(max(sort),0)+1 FROM public.directus_fields WHERE collection=$1::varchar),$3::json,$4)`,[target,field,json(translations),note]);
 const [proof]=(await db.query('SELECT translations,hidden,readonly FROM public.directus_fields WHERE collection=$1 AND field=$2',[target,field])).rows;
 if(!proof||proof.hidden!==false||!isDeepStrictEqual(proof.translations,translations)||(derived&&proof.readonly!==true))throw Error('SERIAL_QTY_METADATA_READBACK_FAILED:'+field);
}
async function configureReleasePages(groups){
 const defaults=(await db.query(`SELECT id,layout,layout_query,layout_options FROM public.directus_presets WHERE collection=$1 AND bookmark IS NULL AND (layout IS NULL OR layout='tabular')`,[releaseCollection])).rows;
 const globals=(await db.query(`SELECT id FROM public.directus_presets WHERE collection=$1 AND bookmark IS NULL AND "user" IS NULL AND role IS NULL`,[releaseCollection])).rows;
 if(globals.length>1)throw Error('RELEASE_DEFAULT_CONFLICT');
 for(const p of defaults)await setPreset(p,true,undefined,releaseCollection);
 if(!globals.length)await setPreset(null,true,undefined,releaseCollection);
 const result=[];
 for(const v of groups.map(releaseView)){
  const prior=(await db.query(`SELECT id,filter::jsonb=$3::jsonb AS matching,layout,layout_query,layout_options FROM public.directus_presets
    WHERE collection=$1 AND bookmark=$2 AND "user" IS NULL AND role IS NULL`,[releaseCollection,v.bookmark,json(v.filter)])).rows;
  if(prior.length>1||prior.some(p=>p.matching!==true))throw Error('SERIAL_QTY_RELEASE_BOOKMARK_CONFLICT:'+v.bookmark);
  result.push({collection_code:v.collection_code,bookmark:v.bookmark,bookmark_id:await setPreset(prior[0],false,v,releaseCollection)});
 }
 return result;
}
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply)await db.query("SELECT pg_advisory_xact_lock(hashtext('ajine:master-character-views'))");
 const {rows:rel}=await db.query(`SELECT many_field,one_collection,one_field FROM public.directus_relations WHERE many_collection=$1
 AND ((many_field='master_collection' AND one_collection=$2) OR (many_field IN ('artwork','custom_back_artwork') AND one_collection='directus_files'))`,[collection,parent]);
 if(rel.length!==3||!rel.some(r=>r.many_field==='master_collection'&&r.one_field==='characters'))throw Error('MASTER_CHARACTER_ARTWORK_OR_COLLECTION_RELATIONS_REQUIRED');
 const {rows:art}=await db.query(`SELECT field,interface,hidden,readonly FROM public.directus_fields WHERE collection=$1 AND field IN ('artwork','custom_back_artwork')`,[collection]);
 if(art.length!==2||art.some(x=>x.hidden!==false||x.readonly!==false||!['file','file-image'].includes(x.interface)))throw Error('MASTER_CHARACTER_ARTWORK_FIELDS_NOT_EDITABLE');
 const {rows:parentFields}=await db.query(`SELECT id,interface,options,hidden,readonly,width FROM public.directus_fields WHERE collection=$1 AND field='characters'`,[parent]);
 if(parentFields.length!==1||parentFields[0].interface!=='list-o2m'||parentFields[0].hidden!==false||parentFields[0].readonly!==false)throw Error('MASTER_COLLECTION_CHARACTER_LIST_REQUIRED');
 const {rows:statusFields}=await db.query("SELECT id,display,display_options FROM public.directus_fields WHERE collection=$1 AND field='status'",[collection]);
 if(statusFields.length!==1||statusFields[0].display!=='labels')throw Error('MASTER_CHARACTER_STATUS_LABELS_REQUIRED');
 const {rows:groups}=await db.query(`SELECT c.id::text AS collection_id,c.collection_code,c.collection_name,count(ch.id)::int AS character_count
 FROM public."AJINE_Master_Collections" c LEFT JOIN public."AJINE_Characters" ch ON ch.master_collection=c.id
 GROUP BY c.id,c.collection_code,c.collection_name ORDER BY c.collection_code`);
 const total=(await db.query('SELECT count(*)::int AS n FROM public."AJINE_Characters"')).rows[0].n;
 if(!groups.length||groups.reduce((n,r)=>n+r.character_count,0)!==total||groups.some(r=>!r.collection_code||!r.collection_name)||new Set(groups.map(r=>r.collection_code)).size!==groups.length)throw Error('MASTER_CHARACTER_PARTITION_INCOMPLETE');
 const views=groups.map(characterView);
 if(new Set(views.map(v=>v.bookmark)).size!==views.length)throw Error('MASTER_CHARACTER_BOOKMARK_NAME_CONFLICT');

 // Update only the all-character table presets and owned, collection-specific bookmarks.
 // Preserve filters, roles, users and unrelated layout preferences.
 const defaults=(await db.query(`SELECT id,layout,layout_query,layout_options,"user",role FROM public.directus_presets
  WHERE collection=$1 AND bookmark IS NULL AND (layout IS NULL OR layout='tabular')`,[collection])).rows;
 const allDefaults=(await db.query(`SELECT id,layout FROM public.directus_presets WHERE collection=$1 AND bookmark IS NULL AND "user" IS NULL AND role IS NULL`,[collection])).rows;
 if(allDefaults.length>1)throw Error('MASTER_CHARACTER_DEFAULT_CONFLICT');
 for(const p of defaults)await setPreset(p,true);
 if(!allDefaults.length)await setPreset(null,true);
 for(const v of views){
  const prior=(await db.query(`SELECT id,filter::jsonb=$3::jsonb AS matching,layout,layout_query,layout_options FROM public.directus_presets
    WHERE collection=$1 AND bookmark=$2 AND "user" IS NULL AND role IS NULL`,[collection,v.bookmark,json(v.filter)])).rows;
  if(prior.length>1||prior.some(p=>p.matching!==true))throw Error('MASTER_CHARACTER_BOOKMARK_CONFLICT:'+v.bookmark);
  v.bookmark_id=await setPreset(prior[0],false,v);
 }

 // Show the existing declared and planned quantities; do not create or edit any stock values.
 await configureQuantityField(collection,'edition_limit','Planned Serial QTY','Declared character quantity. Must match its release planned quantity.');
 await configureQuantityField(releaseCollection,'lifetime_max_supply','Planned Serial QTY','Declared quantity for the release; not a printed or distributed count.');
 await configureQuantityField(releaseCollection,'collection_serial_count','Declared Serial QTY','Assigned destination serial range size; blank until declared. Not a printed count.',{derived:true,create:true});
 await configureQuantityField(releaseCollection,'collection_serial_first','First Serial','First serial in the declared range.',{derived:true,create:true});
 await configureQuantityField(releaseCollection,'collection_serial_last','Last Serial','Last serial in the declared range.',{derived:true,create:true});
 const releaseViews=await configureReleasePages(groups);

 // Each actual master collection item page renders its own relational character list.
 // This updates presentation only: no character records, file references or relation definitions.
 const parentField=parentFields[0];
 const parentOptions=collectionCharacterOptions(parentField.options||{});
 const statusOptions={...statusFields[0].display_options,showAsDot:false};
 if(apply){
  await db.query('UPDATE public.directus_fields SET options=$2::json,width=\'full\' WHERE id=$1',[parentField.id,json(parentOptions)]);
  await db.query("UPDATE public.directus_fields SET display='image' WHERE collection=$1 AND field IN ('artwork','custom_back_artwork')",[collection]);
  await db.query('UPDATE public.directus_fields SET display_options=$2::json WHERE id=$1',[statusFields[0].id,json(statusOptions)]);
  const checked=(await db.query('SELECT options,width FROM public.directus_fields WHERE id=$1',[parentField.id])).rows[0];
  const checkedStatus=(await db.query('SELECT display_options FROM public.directus_fields WHERE id=$1',[statusFields[0].id])).rows[0];
  const thumbs=(await db.query("SELECT count(*)::int AS n FROM public.directus_fields WHERE collection=$1 AND field IN ('artwork','custom_back_artwork') AND display='image' AND hidden=false AND readonly=false",[collection])).rows[0].n;
  if(!isDeepStrictEqual(checked?.options,parentOptions)||checked.width!=='full'||!isDeepStrictEqual(checkedStatus?.display_options,statusOptions)||thumbs!==2)throw Error('MASTER_CHARACTER_PAGE_READBACK_FAILED');
 }
 await db.query('COMMIT');
 console.log(json({apply,verified:true,collection,characterCount:total,views:views.map(({collection_id,collection_code,bookmark,bookmark_id,character_count})=>({collection_id,collection_code,bookmark,bookmark_id,character_count})),readableLayouts:apply,collectionItemPages:apply,serialQuantitiesVisible:apply,releaseViews,artworkFieldsVerified:true,charactersChanged:false,inventoryChanged:false,relationshipsChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
