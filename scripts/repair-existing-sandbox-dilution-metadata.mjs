import pg from 'pg';
import {isDeepStrictEqual} from 'node:util';
import {SANDBOX_REPAIR as s,planSandboxDilutionMetadata} from '../server/repairSandboxDilutionMetadata.mjs';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_EXISTING_SANDBOX_DILUTION_METADATA!=='YES'))throw Error('SANDBOX_METADATA_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const rows=async(sql,args=[]) => (await db.query(sql,args)).rows;

async function readState(){
 const [request]=await rows(`SELECT id,request_code,collection_code,source_collection_code,edition_code,rarity_tier,allocation_status,
  requested_inventory_qty,confirmed_inventory_qty,macro_transfer_ref::text,executed_at,scheduler_enabled,master_collection::text
  FROM public."AJINE_Macro_Allocation_Requests" WHERE id=$1`,[s.requestId]);
 const [batch]=await rows('SELECT event_id::text,collection_code,quantity FROM ajine_private.macro_dilution_batches WHERE event_id=$1',[s.eventId]);
 const releases=await rows(`SELECT r.id::text AS release_id,r.release_code,ch.character_code,c.id::text AS collection_id,c.collection_code,c.distribution_enabled AS collection_distribution_enabled,
  r.rarity_tier,r.status,r.distribution_enabled,r.lifetime_max_supply,r.artwork::text AS release_artwork,
  r.collection_serial_prefix,r.collection_serial_first,r.collection_serial_last,r.collection_serial_count,
  ch.artwork::text AS front_artwork,ch.custom_back_artwork::text AS back_artwork,
  f.type AS front_type,f.filesize AS front_bytes,back.type AS back_type,back.filesize AS back_bytes,
  b.collection_rarity,b.quantity,stock.lifetime_max_supply AS supply_quantity,stock.reserved_count,stock.confirmed_count
  FROM ajine_private.macro_dilution_batch_releases b JOIN public."AJINE_Master_Releases" r ON r.id=b.release_id
  JOIN public."AJINE_Characters" ch ON ch.id=r.character JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
  JOIN public.directus_files f ON f.id=ch.artwork JOIN public.directus_files back ON back.id=ch.custom_back_artwork
  JOIN ajine_private.mystery_release_supply stock ON stock.release_id=r.id WHERE b.event_id=$1 ORDER BY ch.character_code`,[s.eventId]);
 const journal=await rows(`SELECT accounting_scope,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units,credit_units,source_reference
  FROM ajine_private.macro_official_journal WHERE transaction_id=$1 ORDER BY line_ref`,[s.eventId]);
 const [{n:serialLogCount}]=await rows('SELECT count(*)::int AS n FROM public."Dilution_Serial_Log" WHERE request_id=$1 OR destination_collection=$2 OR transaction_ref=$3',[s.requestId,s.collectionCode,s.eventId]);
 const [{n:submissionCount}]=await rows('SELECT count(*)::int AS n FROM ajine_private.serial_dilution_submissions WHERE request_id=$1 OR collection_code=$2',[s.requestId,s.collectionCode]);
 return {request,batch,releases,journal,serialLogCount,submissionCount};
}

// Record the currently posted inventory and relevant accounting exactly, independent of metadata.
async function inventorySnapshot(){
 return (await rows(`SELECT jsonb_build_object(
  'supply',(SELECT jsonb_agg(to_jsonb(t) ORDER BY release_id) FROM ajine_private.mystery_release_supply t),
  'request',(SELECT to_jsonb(t) FROM public."AJINE_Macro_Allocation_Requests" t WHERE id=$1),
  'batch',(SELECT to_jsonb(t) FROM ajine_private.macro_dilution_batches t WHERE event_id=$2),
  'reductions',(SELECT jsonb_agg(to_jsonb(t) ORDER BY release_id) FROM ajine_private.macro_common_reductions t WHERE event_id=$2),
  'batchReleases',(SELECT jsonb_agg(to_jsonb(t) ORDER BY release_id) FROM ajine_private.macro_dilution_batch_releases t WHERE event_id=$2),
  'journal',(SELECT jsonb_agg(to_jsonb(t) ORDER BY line_ref) FROM ajine_private.macro_official_journal t WHERE transaction_id=$2),
  'ledger',(SELECT jsonb_agg(to_jsonb(t) ORDER BY accounting_scope,account_code,collection_code,release_ref,rarity_tier)
     FROM ajine_private.macro_official_ledger t),
  'serialLog',(SELECT count(*) FROM public."Dilution_Serial_Log"),
  'submissions',(SELECT count(*) FROM ajine_private.serial_dilution_submissions)
 ) AS snapshot`,[s.requestId,s.eventId]))[0].snapshot;
}
try{
 await db.connect();
 await db.query(apply?'BEGIN ISOLATION LEVEL REPEATABLE READ':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 if((await rows('SELECT current_database() AS n'))[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply){
  // Serialize against both the legacy executor and the current Macro print path.
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[s.eventId]);
  await db.query('SELECT id FROM public."AJINE_Macro_Allocation_Requests" WHERE id=$1 FOR UPDATE',[s.requestId]);
  await db.query(`SELECT r.id FROM ajine_private.macro_dilution_batch_releases b JOIN public."AJINE_Master_Releases" r ON r.id=b.release_id
   JOIN public."AJINE_Characters" ch ON ch.id=r.character JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
   WHERE b.event_id=$1 FOR UPDATE OF r,ch,c`,[s.eventId]);
 }
 const state=await readState();
 const plan=planSandboxDilutionMetadata(state);
 const [{n:totalReleases}]=await rows(`SELECT count(*)::int AS n FROM public."AJINE_Master_Releases" r JOIN public."AJINE_Characters" ch ON ch.id=r.character
  JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection WHERE c.collection_code=$1`,[s.collectionCode]);
 if(totalReleases!==plan.length)throw Error('SANDBOX_COLLECTION_RELEASE_COUNT_MISMATCH');
 const [{n:conflicts}]=await rows(`SELECT count(*)::int AS n FROM public."AJINE_Master_Releases" WHERE collection_serial_prefix=ANY($1::text[]) AND NOT(id=ANY($2::uuid[]))`,
  [plan.map(p=>p.prefix),plan.map(p=>p.releaseId)]);
 if(conflicts!==0)throw Error('DESTINATION_SERIAL_PREFIX_ALREADY_USED');
 const before=await inventorySnapshot();
 let changed=0;
 if(apply){
  for(const p of plan.filter(x=>x.needsUpdate)){
   const r=await db.query(`UPDATE public."AJINE_Master_Releases" SET artwork=$2::uuid,collection_serial_prefix=$3,collection_serial_first=$4,collection_serial_last=$5,collection_serial_count=$6
    WHERE id=$1::uuid AND status='draft' AND distribution_enabled=false`,[p.releaseId,p.frontArtwork,p.prefix,p.first,p.last,p.quantity]);
   if(r.rowCount!==1)throw Error('SANDBOX_METADATA_UPDATE_FAILED:'+p.releaseCode);
   changed++;
  }
  const after=planSandboxDilutionMetadata(await readState());
  if(after.some(p=>p.needsUpdate)||!isDeepStrictEqual(after,plan.map(p=>({...p,needsUpdate:false}))))throw Error('SANDBOX_METADATA_READBACK_FAILED');
  if(!isDeepStrictEqual(before,await inventorySnapshot()))throw Error('POSTED_INVENTORY_OR_ACCOUNTING_CHANGED');
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,requestId:s.requestId,eventId:s.eventId,existingConfirmedUnits:s.quantity,releaseCount:plan.length,
  releaseMetadataUpdated:changed,frontArtworkLinked:apply||plan.every(p=>!p.needsUpdate),backArtworkVerifiedOnCharacter:true,
  declaredDestinationSerialUnits:apply?s.quantity:plan.filter(p=>!p.needsUpdate).reduce((n,p)=>n+p.quantity,0),
  historicalSourceSerialsVerified:false,individualLineageWritten:false,distributionEnabled:false,inventoryChanged:false,journalChanged:false,requestChanged:false,additionalMacroUnits:0,
  ranges:plan.map(({releaseCode,first,last,quantity})=>({releaseCode,first,last,quantity}))}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
