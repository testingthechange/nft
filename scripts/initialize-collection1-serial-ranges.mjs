/**
 * Collection 1 serial-range initializer.
 *
 * Writes only serial range metadata onto the existing 13 AJINE_Master_Releases
 * rows belonging to STREET-PHARAOHS. It does not create 40m card rows.
 * Each individual Card Serial ID is deterministic from the stored prefix and
 * its one-based sequence number, and can be resolved on demand.
 *
 * Dry-run by default. Apply requires --apply and explicit confirmation.
 * No Edition, Macro, dilution, Second Chance, NFT or Cereal writes.
 */
import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {buildCollection1SerialPlan} from '../server/collections/collection1Serials.mjs';

const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
const apply=process.argv.includes('--apply');
if(!connectionString)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
if(apply&&process.env.AJINE_CONFIRM_COLLECTION1_SERIAL_RANGES!=='YES')
 throw Error('AJINE_CONFIRM_COLLECTION1_SERIAL_RANGES=YES_REQUIRED');

const db=new pg.Client({
 connectionString,connectionTimeoutMillis:7000,statement_timeout:60000,
 ssl:process.env.PGSSLMODE==='require'?{rejectUnauthorized:false}:undefined
});
let transaction=false;
try{
 await db.connect();
 await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 transaction=true;
 const identity=(await db.query('SELECT current_database() AS name')).rows[0];
 if(identity?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');

 // Apply only the additive metadata migration, in this same transaction.
 const migration=await readFile(new URL('../server/migrations/collection1_serial_ranges.sql',import.meta.url),'utf8');
 const statements=migration.trim().replace(/^BEGIN;\s*/i,'').replace(/\s*COMMIT;\s*$/i,'');
 if(!statements.includes('ADD COLUMN IF NOT EXISTS collection_serial_prefix'))throw Error('UNEXPECTED_SERIAL_MIGRATION');
 // Apply the additive DDL inside the transaction in both modes. Dry-run rolls
 // it back at the end, so subsequent validation can inspect the proposed columns.
 await db.query(statements);

 const {rows}=await db.query(`
  SELECT r.id::text AS release_id,r.release_code,r.release_name,
         r.lifetime_max_supply,r.rarity_tier,r.collection_serial_prefix,
         r.collection_serial_first,r.collection_serial_last,r.collection_serial_count,
         r.status AS release_status,r.distribution_enabled AS release_distribution_enabled,
         ch.character_code,ch.character_name,ch.status AS character_status,
         ch.artwork AS character_artwork,r.artwork AS release_artwork,
         c.collection_code,c.collection_name,c.status AS collection_status,
         c.distribution_enabled AS collection_distribution_enabled
  FROM public."AJINE_Master_Releases" r
  JOIN public."AJINE_Characters" ch ON ch.id=r.character
  JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
  WHERE c.collection_code=$1
  ORDER BY r.release_code
  FOR UPDATE OF r
 `,['STREET-PHARAOHS']);
 if(rows.length!==13)throw Error('COLLECTION1_RELEASE_COUNT_NOT_13');
 if(rows.some(x=>x.collection_code!=='STREET-PHARAOHS'))throw Error('COLLECTION1_SCOPE_MISMATCH');
 if(rows.some(x=>x.release_distribution_enabled===true)||rows[0].collection_distribution_enabled===true)
  throw Error('COLLECTION1_DISTRIBUTION_MUST_REMAIN_DISABLED');

 const plan=buildCollection1SerialPlan(rows);
 const assignments=plan.releases.map(range=>{
  const row=rows.find(x=>x.release_code===range.releaseCode);
  const prefix=`STREET-PHARAOHS-${range.releaseCode}`;
  return {releaseId:row.release_id,releaseCode:range.releaseCode,prefix,
   first:range.firstSerial,last:range.lastSerial,count:range.quantity,
   existing:{prefix:row.collection_serial_prefix,first:row.collection_serial_first,
    last:row.collection_serial_last,count:row.collection_serial_count}};
 });
 for(const item of assignments){
  const old=item.existing;
  const hasAny=[old.prefix,old.first,old.last,old.count].some(v=>v!==null);
  const matches=old.prefix===item.prefix&&old.first===item.first&&old.last===item.last&&Number(old.count)===item.count;
  if(hasAny&&!matches)throw Error('EXISTING_SERIAL_RANGE_CONFLICT:'+item.releaseCode);
 }
 const result={
  mode:apply?'apply':'dry_run',
  collectionCode:plan.collectionCode,
  totalUnits:plan.totalUnits,
  releaseCount:plan.releaseCount,
  pairedShowcases:plan.pairedShowcases.map(x=>({rarityTier:x.rarityTier,characterCount:x.characterCount,combinedQuantity:x.combinedQuantity})),
  serialRanges:assignments.map(({releaseCode,prefix,first,last,count})=>({releaseCode,prefix,first,last,count})),
  rowsToUpdate:assignments.filter(x=>x.existing.prefix===null).length,
  individualCardRowsCreated:0,
  inventoryCapacityChanged:false,
  distributionEnabled:false
 };
 console.log(JSON.stringify(result,null,2));

 if(apply){
  for(const item of assignments){
   await db.query(`UPDATE public."AJINE_Master_Releases"
    SET collection_serial_prefix=$1,collection_serial_first=$2,
        collection_serial_last=$3,collection_serial_count=$4
    WHERE id=$5`,[item.prefix,item.first,item.last,item.count,item.releaseId]);
  }
  const {rows:check}=await db.query(`SELECT count(*)::int AS release_count,
    sum(collection_serial_count)::bigint AS total_units,
    count(*) FILTER(WHERE collection_serial_prefix IS NULL OR collection_serial_first IS NULL OR collection_serial_last IS NULL OR collection_serial_count IS NULL)::int AS missing
    FROM public."AJINE_Master_Releases" r
    JOIN public."AJINE_Characters" ch ON ch.id=r.character
    JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
    WHERE c.collection_code=$1`,['STREET-PHARAOHS']);
  if(check[0].release_count!==13||Number(check[0].total_units)!==40000000||check[0].missing!==0)
   throw Error('COLLECTION1_SERIAL_RANGE_READBACK_FAILED');
  await db.query('COMMIT');transaction=false;
  console.log('PASS: 13 Collection 1 release rows now carry verified serial ranges; no individual card rows created.');
 }else{
  await db.query('ROLLBACK');transaction=false;
  console.log('DRY RUN ONLY. No database changes made.');
 }
}catch(error){
 if(transaction)await db.query('ROLLBACK').catch(()=>{});
 console.error('COLLECTION1_SERIAL_INITIALIZER_FAILED:',error.message);
 process.exitCode=1;
}finally{await db.end().catch(()=>{});}
