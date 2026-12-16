import pg from 'pg';
import {isDeepStrictEqual} from 'node:util';
import {DILUTION_SERIAL_LOG as target,dilutionSerialViews,dilutionSerialPageLayout} from '../server/dilutionSerialLogViews.mjs';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_DILUTION_SERIAL_LOG_VIEWS!=='YES'))throw Error('DILUTION_SERIAL_LOG_VIEWS_CONFIRMATION_REQUIRED');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!connectionString)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:30000});
const read=async(sql,params=[]) => (await db.query(sql,params)).rows;
const json=JSON.stringify;
async function setPreset(prior,view){
 const config=dilutionSerialPageLayout(prior,!view);
 if(!apply)return prior?.id??null;
 let id=prior?.id;
 if(id)await db.query('UPDATE public.directus_presets SET layout=$2,layout_query=$3::json,layout_options=$4::json WHERE id=$1',[id,config.layout,json(config.layout_query),json(config.layout_options)]);
 else id=(await read('INSERT INTO public.directus_presets(collection,bookmark,layout,layout_query,layout_options,filter,icon) VALUES($1,$2,$3,$4::json,$5::json,$6::json,$7) RETURNING id',[target,view?.bookmark??null,config.layout,json(config.layout_query),json(config.layout_options),view?json(view.filter):null,view?'folder_open':null]))[0].id;
 const [row]=await read('SELECT collection,bookmark,filter,layout,layout_query,layout_options FROM public.directus_presets WHERE id=$1',[id]);
 if(!row||row.collection!==target||row.layout!==config.layout||!isDeepStrictEqual(row.layout_query,config.layout_query)||!isDeepStrictEqual(row.layout_options,config.layout_options)||
 (view&&(row.bookmark!==view.bookmark||!isDeepStrictEqual(row.filter,view.filter))))throw Error('DILUTION_SERIAL_PRESET_READBACK_FAILED:'+id);
 return id;
}
async function counts(){
 return (await read('SELECT count(*)::int AS total,count(DISTINCT source_serial)::int AS sources,count(DISTINCT destination_serial)::int AS destinations FROM public."Dilution_Serial_Log"'))[0];
}
try{
 await db.connect();await db.query(apply?'BEGIN ISOLATION LEVEL REPEATABLE READ':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 if((await read('SELECT current_database() AS n'))[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply)await db.query("SELECT pg_advisory_xact_lock(hashtext('ajine:dilution-serial-log-views'))");
 const [meta]=await read('SELECT hidden,singleton FROM public.directus_collections WHERE collection=$1',[target]);
 if(!meta||meta.hidden!==false||meta.singleton!==false)throw Error('DILUTION_SERIAL_COLLECTION_NOT_VISIBLE');
 const before=await counts();
 const groups=await read('SELECT c.collection_code,c.collection_name,count(l.id)::int AS conversion_count FROM public."AJINE_Master_Collections" c LEFT JOIN public."Dilution_Serial_Log" l ON l.destination_collection=c.collection_code GROUP BY c.collection_code,c.collection_name ORDER BY c.collection_code');
 const views=dilutionSerialViews(groups,before.total);
 // Respect personal/default filters, and do not overwrite a conflicting bookmark.
 const defaults=await read('SELECT id,layout,layout_query,layout_options FROM public.directus_presets WHERE collection=$1 AND bookmark IS NULL AND (layout IS NULL OR layout=\'tabular\')',[target]);
 const globals=await read('SELECT id FROM public.directus_presets WHERE collection=$1 AND bookmark IS NULL AND "user" IS NULL AND role IS NULL',[target]);
 if(globals.length>1)throw Error('DILUTION_SERIAL_DEFAULT_CONFLICT');
 for(const p of defaults)await setPreset(p);
 if(!globals.length)await setPreset(null);
 for(const v of views){
  const prior=await read('SELECT id,layout,layout_query,layout_options,filter::jsonb=$3::jsonb AS matching FROM public.directus_presets WHERE collection=$1 AND bookmark=$2 AND "user" IS NULL AND role IS NULL',[target,v.bookmark,json(v.filter)]);
  if(prior.length>1||prior.some(p=>p.matching!==true))throw Error('DILUTION_SERIAL_BOOKMARK_CONFLICT:'+v.bookmark);
  v.bookmark_id=await setPreset(prior[0],v);
 }
 if(!isDeepStrictEqual(before,await counts()))throw Error('DILUTION_SERIAL_COUNTS_CHANGED');
 await db.query('COMMIT');
 console.log(json({apply,collection:target,conversionRecords:before.total,uniqueSourceSerials:before.sources,uniqueDestinationSerials:before.destinations,views:views.map(({collection_code,bookmark,bookmark_id,conversion_count})=>({collection_code,bookmark,bookmark_id,conversion_count})),partitionedBy:'destination_collection',inventoryChanged:false,journalChanged:false,serialsChanged:false,permissionsChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
