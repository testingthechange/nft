import pg from 'pg';
import {readMasterCollections} from './masterCollectionsRead.mjs';
import {readMasterCharacters} from './masterCharactersRead.mjs';
import {readMasterReleases} from './masterReleasesRead.mjs';
import {gatherMacroEligibleInventory} from './macroEligibleInventoryBoard.mjs';

// A non-mutating diagnostic adapter. The database edition switch controls the result.
// The output is never sufficient authority for reservation or distribution.
export async function readG2LiveInventory({
 token=process.env.AJINE_DIRECTUS_TOKEN,
 databaseUrl=process.env.AJINE_CAMPAIGN_DATABASE_URL,
 now=Date.now(),
 connect,
 readers
}={}){
 if(!token||!databaseUrl||!Number.isFinite(now))throw Error('G2_CREDENTIALS_OR_CLOCK_REQUIRED');
 const master=readers??[readMasterCollections,readMasterCharacters,readMasterReleases];
 if(!Array.isArray(master)||master.length!==3)throw Error('G2_READERS_REQUIRED');
 // Avoid returning incomplete candidates if any upstream call fails.
 const payloads=await Promise.all(master.map(read=>read({token})));
 const [collections,characters,releases]=payloads.map((value,i)=>{
  const result=JSON.parse(value);
  const keys=['collections','characters','releases'];
  const versions=['mystery.collections.v1','mystery.characters.v1','mystery.releases.v1'];
  if(result.schemaVersion!==versions[i]||!Array.isArray(result[keys[i]]))throw Error('G2_MASTER_SCHEMA_MISMATCH');
  return result[keys[i]];
 });
 const db=connect?await connect(databaseUrl):new pg.Client({connectionString:databaseUrl,connectionTimeoutMillis:10000,statement_timeout:15000});
 try{
  if(!connect)await db.connect();
  await db.query('BEGIN READ ONLY');
  const identity=(await db.query("SELECT current_database() AS name")).rows[0];
  if(identity?.name!=='ajine_nft_postgres')throw Error('G2_WRONG_DATABASE');
  const e=await db.query("SELECT edition_code, lifetime_max_supply, distribution_enabled FROM ajine_private.macro_edition_budget WHERE edition_code=$1",['GLOBAL-MACRO-I']);
  if(e.rows.length!==1||String(e.rows[0].lifetime_max_supply)!=='40000000')throw Error('G2_EDITION_CONFLICT');
  const supply=await db.query("SELECT release_id, edition_code, rarity_tier, lifetime_max_supply, reserved_count, confirmed_count FROM ajine_private.mystery_release_supply WHERE edition_code=$1",['GLOBAL-MACRO-I']);
  const rows=supply.rows.map(row=>({...row,release_id:String(row.release_id).toLowerCase()}));
  const output=gatherMacroEligibleInventory({edition:e.rows[0],collections,characters,releases,supplies:rows,now});
  return {...output,snapshotTime:new Date(now).toISOString(),inventoryChanged:false,reservationAuthorized:false};
 }finally{
  try{await db.query('ROLLBACK');}finally{await db.end();}
 }
}
