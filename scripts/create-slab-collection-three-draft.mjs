import pg from 'pg';
import {isDeepStrictEqual} from 'node:util';
import {SLAB_COLLECTION as p,slabCollectionBlueprint,assertSlabDraft} from '../server/slabCollectionDraft.mjs';
import {characterView,characterPageLayout} from '../server/masterCharacterPageLayout.mjs';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_SLAB_COLLECTION_DRAFT!=='YES'))throw Error('SLAB_DRAFT_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const rows=async(sql,args=[]) => (await db.query(sql,args)).rows;
const plan=slabCollectionBlueprint();
const collectionRead=()=>rows('SELECT id::text,collection_code,collection_name,status,distribution_enabled,activation_at FROM public."AJINE_Master_Collections" WHERE collection_code=$1',[p.code]);
const characterRead=()=>rows('SELECT id,character_code,character_name,rarity_tier,edition_limit,status,master_collection::text,artwork::text,custom_back_artwork::text FROM public."AJINE_Characters" WHERE master_collection IN (SELECT id FROM public."AJINE_Master_Collections" WHERE collection_code=$1) OR character_code=ANY($2::text[]) ORDER BY character_code',[p.code,plan.map(x=>x.code)]);
const releaseRead=()=>rows(`SELECT r.id::text,r.release_code,r.release_name,r.character,r.rarity_tier,r.lifetime_max_supply,r.status,r.distribution_enabled,r.release_type,r.distribution_weight,r.activation_at
 FROM public."AJINE_Master_Releases" r JOIN public."AJINE_Characters" ch ON ch.id=r.character
 WHERE ch.master_collection IN (SELECT id FROM public."AJINE_Master_Collections" WHERE collection_code=$1) OR r.release_code=ANY($2::text[]) ORDER BY release_code`,[p.code,plan.map(x=>x.releaseCode)]);
const requestRead=()=>rows(`SELECT id,request_code,collection_code,master_collection::text,source_collection_code,edition_code,rarity_tier,requested_inventory_qty,confirmed_inventory_qty,allocation_status,scheduler_enabled,executed_at,scheduled_injection_at,macro_transfer_ref
 FROM public."AJINE_Macro_Allocation_Requests" WHERE request_code=$1 OR collection_code=$2 ORDER BY id`,[p.requestCode,p.code]);
async function snapshot(){
 return (await rows(`SELECT jsonb_build_object(
 'stock',(SELECT jsonb_agg(to_jsonb(s) ORDER BY release_id) FROM ajine_private.mystery_release_supply s),
 'batches',(SELECT count(*) FROM ajine_private.macro_dilution_batches),
 'submissions',(SELECT count(*) FROM ajine_private.serial_dilution_submissions),
 'lineages',(SELECT count(*) FROM public."Dilution_Serial_Log"),
 'journal',(SELECT jsonb_agg(to_jsonb(j) ORDER BY line_ref) FROM ajine_private.macro_official_journal j),
 'ledger',(SELECT jsonb_agg(to_jsonb(l) ORDER BY accounting_scope,account_code,collection_code,release_ref,rarity_tier) FROM ajine_private.macro_official_ledger l)
 ) AS snapshot`))[0].snapshot;
}
try{
 await db.connect();await db.query(apply?'BEGIN ISOLATION LEVEL REPEATABLE READ':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 if((await rows('SELECT current_database() AS n'))[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply){
  await db.query("SELECT pg_advisory_xact_lock(hashtext('ajine:master-character-views'))");
  await db.query('LOCK TABLE public."AJINE_Master_Collections",public."AJINE_Characters",public."AJINE_Master_Releases",public."AJINE_Macro_Allocation_Requests" IN SHARE ROW EXCLUSIVE MODE');
 }
 const before=await snapshot();
 let collections=await collectionRead(),characters=await characterRead(),releases=await releaseRead(),requests=await requestRead();
 const existed=collections.length||characters.length||releases.length||requests.length;
 if(existed){
  if(collections.length!==1||requests.length!==1)throw Error('SLAB_PARTIAL_OR_DUPLICATE_DRAFT');
  assertSlabDraft({collection:collections[0],characters,releases,request:requests[0]});
 }else if(apply){
  const [c]=await rows(`INSERT INTO public."AJINE_Master_Collections"(id,collection_code,collection_name,status,distribution_enabled) VALUES(gen_random_uuid(),$1,$2,'draft',false) RETURNING id::text`,[p.code,p.name]);
  for(const x of plan){
   const [ch]=await rows(`INSERT INTO public."AJINE_Characters"(status,character_code,character_name,rarity_tier,edition_limit,master_collection) VALUES('draft',$1,$2,$3,$4,$5::uuid) RETURNING id`,[x.code,x.name,x.rarity,x.quantity,c.id]);
   await db.query(`INSERT INTO public."AJINE_Master_Releases"(id,release_code,release_name,"character",release_type,rarity_tier,lifetime_max_supply,distribution_weight,status,distribution_enabled)
     VALUES(gen_random_uuid(),$1,$2,$3,'original',$4,$5,0,'draft',false)`,[x.releaseCode,x.name,ch.id,x.rarity,x.quantity]);
  }
  await db.query(`INSERT INTO public."AJINE_Macro_Allocation_Requests"(request_code,collection_code,edition_code,source_collection_code,rarity_tier,requested_inventory_qty,confirmed_inventory_qty,allocation_status,scheduler_enabled,master_collection)
   VALUES($1,$2,$3,$4,'Common',$5,0,'draft',false,$6::uuid)`,[p.requestCode,p.code,p.edition,p.source,p.quantity,c.id]);
  collections=await collectionRead();characters=await characterRead();releases=await releaseRead();requests=await requestRead();
  if(collections.length!==1||requests.length!==1)throw Error('SLAB_DRAFT_READBACK_FAILED');
  assertSlabDraft({collection:collections[0],characters,releases,request:requests[0]});
 }
 // Same character table, own filtered page, and the normal master collection item page.
 const view=characterView({collection_code:p.code,collection_name:p.name});
 const existing=await rows(`SELECT id,filter FROM public.directus_presets WHERE collection='AJINE_Characters' AND bookmark=$1 AND "user" IS NULL AND role IS NULL`,[view.bookmark]);
 if(existing.length>1||existing.some(v=>!isDeepStrictEqual(v.filter,view.filter)))throw Error('SLAB_BOOKMARK_CONFLICT');
 let bookmarkId=existing[0]?.id??null;
 if(apply&&!bookmarkId){
  const layout=characterPageLayout();
  bookmarkId=(await rows(`INSERT INTO public.directus_presets(collection,bookmark,layout,layout_query,layout_options,filter,icon)
   VALUES('AJINE_Characters',$1,'tabular',$2::json,$3::json,$4::json,'folder_open') RETURNING id`,
   [view.bookmark,JSON.stringify(layout.layout_query),JSON.stringify(layout.layout_options),JSON.stringify(view.filter)]))[0].id;
 }
 if(apply){
  const [proof]=await rows('SELECT filter FROM public.directus_presets WHERE id=$1',[bookmarkId]);
  if(!isDeepStrictEqual(proof?.filter,view.filter))throw Error('SLAB_BOOKMARK_READBACK_FAILED');
  const [{n}]=await rows('SELECT count(*)::int AS n FROM ajine_private.mystery_release_supply WHERE release_id=ANY($1::uuid[])',[releases.map(r=>r.id)]);
  if(n!==0||!isDeepStrictEqual(before,await snapshot()))throw Error('SLAB_STOCK_OR_JOURNAL_CHANGED');
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,collectionCode:p.code,collectionName:p.name,collectionId:collections[0]?.id??null,bookmarkId,requestId:requests[0]?.id??null,
  requestCode:p.requestCode,plannedUnits:p.quantity,characters:plan,artworkStillNeeded:characters.length?characters.filter(c=>!c.artwork||!c.custom_back_artwork).length:3,
  draftCreated:apply&&!existed,requestSubmitted:false,distributionEnabled:false,inventoryChanged:false,journalChanged:false,additionalMacroUnits:0}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
