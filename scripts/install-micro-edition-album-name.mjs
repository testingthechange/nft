import pg from 'pg';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_MICRO_EDITION_ALBUM_NAME!=='YES'))throw Error('MICRO_EDITION_ALBUM_NAME_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const collection='Edition_Micro',field='album_campaign',display='related-values',template='{{album_title}}';
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const {rows:relations}=await db.query(`SELECT one_collection FROM public.directus_relations WHERE many_collection=$1 AND many_field=$2`,[collection,field]);
 if(relations.length!==1||relations[0].one_collection!=='AJINE_Album_Campaigns')throw Error('MICRO_ALBUM_RELATION_INVALID');
 const read=async()=>(await db.query(`SELECT id,interface,display,display_options,translations FROM public.directus_fields WHERE collection=$1 AND field=$2`,[collection,field])).rows;
 const prior=await read();
 if(prior.length!==1||prior[0].interface!=='select-dropdown-m2o')throw Error('MICRO_ALBUM_FIELD_INVALID');
 const albums=async()=>(await db.query(`SELECT e.id,e.album_campaign,a.album_title,e.edition_number,e.edition_quantity,e.first_copy_number,e.last_copy_number,e.backside_color
 FROM public."Edition_Micro" e LEFT JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign ORDER BY e.id`)).rows;
 const before=await albums();
 if(before.some(x=>typeof x.album_title!=='string'||!x.album_title.trim()))throw Error('MICRO_ALBUM_TITLE_MISSING');
 if(apply){
  const translations=[...(prior[0].translations||[]).filter(t=>t.language!=='en-US'),{language:'en-US',translation:'Album Name'}];
  const options={...(prior[0].display_options||{}),template};
  const result=await db.query(`UPDATE public.directus_fields SET display=$2,display_options=$3::json,translations=$4::json WHERE id=$1`,[prior[0].id,display,JSON.stringify(options),JSON.stringify(translations)]);
  const after=await read();
  if(result.rowCount!==1||after.length!==1||after[0].display!==display||after[0].display_options?.template!==template||!after[0].translations?.some(t=>t.language==='en-US'&&t.translation==='Album Name')||JSON.stringify(await albums())!==JSON.stringify(before))throw Error('MICRO_ALBUM_DISPLAY_READBACK_FAILED');
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,verified:true,collection,displayLabel:'Album Name',albums:before.map(({album_title,edition_number,edition_quantity})=>({album_title,edition_number,edition_quantity})),editionChanged:false,inventoryChanged:false,ledgerChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
