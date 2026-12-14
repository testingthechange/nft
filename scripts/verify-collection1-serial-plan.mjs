/**
 * Read-only verification of Collection 1's serial plan against NFT Directus.
 * No inventory rows or serials are created or written.
 */
import pg from 'pg';
import {buildCollection1SerialPlan} from '../server/collections/collection1Serials.mjs';

const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!connectionString)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
const db=new pg.Client({
 connectionString,
 connectionTimeoutMillis:7000,
 statement_timeout:30000,
 ssl:process.env.PGSSLMODE==='require'?{rejectUnauthorized:false}:undefined
});
let transaction=false;
try{
 await db.connect();
 await db.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
 transaction=true;
 const identity=(await db.query('SELECT current_database() AS name')).rows[0];
 if(identity?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 const {rows}=await db.query(`
  SELECT r.release_code,r.lifetime_max_supply,
         r.release_name,r.rarity_tier,r.status AS release_status,
         r.distribution_enabled AS release_distribution_enabled,
         r.artwork AS release_artwork,
         ch.character_code,ch.character_name,ch.status AS character_status,
         ch.artwork AS character_artwork,
         c.collection_code,c.collection_name,c.status AS collection_status,
         c.distribution_enabled AS collection_distribution_enabled
  FROM public."AJINE_Master_Releases" r
  JOIN public."AJINE_Characters" ch ON ch.id=r.character
  JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
  WHERE c.collection_code=$1
  ORDER BY r.release_code
 `,['STREET-PHARAOHS']);
 if(rows.length!==13)throw Error('COLLECTION1_RELEASE_COUNT_NOT_13');
 if(rows.some(x=>x.collection_code!=='STREET-PHARAOHS'))throw Error('COLLECTION1_SCOPE_MISMATCH');
 const plan=buildCollection1SerialPlan(rows);
 const result={
  database:identity.name,
  collectionCode:plan.collectionCode,
  collectionName:rows[0]?.collection_name,
  characterCount:new Set(rows.map(x=>x.character_code)).size,
  releaseCount:plan.releaseCount,
  totalUnits:plan.totalUnits,
  releaseStatuses:[...new Set(rows.map(x=>x.release_status))],
  characterStatuses:[...new Set(rows.map(x=>x.character_status))],
  collectionStatus:rows[0]?.collection_status,
  artworkAssignedCount:rows.filter(x=>x.release_artwork||x.character_artwork).length,
  distributionEnabled:rows.some(x=>x.release_distribution_enabled)||rows[0]?.collection_distribution_enabled===true,
  pairedShowcases:plan.pairedShowcases,
  serialRanges:plan.releases,
  serialsMaterialized:false,
  inventoryChanged:false
 };
 console.log(JSON.stringify(result,null,2));
 await db.query('COMMIT');transaction=false;
}catch(error){
 if(transaction)await db.query('ROLLBACK').catch(()=>{});
 console.error('COLLECTION1_SERIAL_PLAN_VERIFY_FAILED:',error.message);
 process.exitCode=1;
}finally{await db.end().catch(()=>{});}
