import pg from 'pg';
import {gatherMacroEligibleInventory} from './macroEligibleInventoryBoard.mjs';

// Authoritative, read-only eligibility adapter. Checks entire live release /
// character / collection chain, not merely available inventory quantities.
// Excludes the macro test collection and unapproved album scopes by design.
export function createMacroOriginalReadPorts({
 connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,
 clientFactory=options=>new pg.Client(options),
 now=()=>Date.now()
}={}){
 async function read(fn){
  if(!connectionString)throw Error('MACRO_ORIGINAL_READ_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  try{
   await db.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const {rows:identity}=await db.query('SELECT current_database() AS database');
   if(identity.length!==1||identity[0].database!=='ajine_nft_postgres')throw Error('MACRO_ORIGINAL_READ_DB_MISMATCH');
   const result=await fn(db);
   await db.query('COMMIT');
   return result;
  }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
  finally{await db.end().catch(()=>{});}
 }
 return Object.freeze({
  // Collection 1 is the source for random printing. This query deliberately
  // does not use macro_edition_budget as a selection source. Edition ownership
  // is only checked against the supply rows; issuance remains separately gated
  // by the existing protected reserve/confirm functions.
  async readStreetPharaohInventory(){
   return read(async db=>{
    const {rows:collection}=await db.query(`SELECT id::text AS id,collection_code,status,distribution_enabled,activation_at
      FROM public."AJINE_Master_Collections" WHERE collection_code='STREET-PHARAOHS'`);
    if(collection.length!==1)throw Error('STREET_PHARAOHS_COLLECTION_REQUIRED');
    const {rows}=await db.query(`SELECT r.id::text AS "releaseId",r.rarity_tier AS "rarityTier",
       r.status AS "releaseStatus",r.distribution_enabled AS "releaseEnabled",
       r.activation_at AS "releaseActivation",r.deactivation_at AS "releaseDeactivation",
       r.album_scope AS "albumScope",s.edition_code AS "editionCode",
       s.lifetime_max_supply AS "capacity",s.reserved_count AS "reserved",
       s.confirmed_count AS "confirmed"
       FROM public."AJINE_Master_Releases" r
       JOIN public."AJINE_Characters" ch ON ch.id=r.character
       JOIN ajine_private.mystery_release_supply s ON s.release_id=r.id
       WHERE ch.master_collection=$1::uuid AND s.edition_code='GLOBAL-MACRO-I'
       ORDER BY r.id`,[collection[0].id]);
    const nowMs=now();
    const activeDate=v=>v!=null&&Number.isFinite(new Date(v).getTime())&&new Date(v).getTime()<=nowMs;
    const collectionActive=collection[0].status==='active'&&collection[0].distribution_enabled===true
      &&activeDate(collection[0].activation_at);
    const releases=[];
    for(const r of rows){
     const available=Number(r.capacity)-Number(r.reserved)-Number(r.confirmed);
     if(!Number.isSafeInteger(available)||available<0)throw Error('STREET_PHARAOHS_LEDGER_INVALID');
     if(!collectionActive||r.releaseStatus!=='active'||r.releaseEnabled!==true
      ||!activeDate(r.releaseActivation)
      ||(r.releaseDeactivation!=null&&new Date(r.releaseDeactivation).getTime()<=nowMs)
      ||r.albumScope!=='all'||available===0)continue;
     releases.push({releaseId:r.releaseId,rarityTier:r.rarityTier,available});
    }
    return {schemaVersion:'macro.street-pharaohs.inventory.v1',
      collectionCode:'STREET-PHARAOHS',active:collectionActive,
      releases,inventoryChanged:false,distributionAuthorized:false};
   });
  },
  async readVerifiedMicro({registrationId}={}){
   if(typeof registrationId!=='string'||!registrationId.trim())throw Error('REGISTRATION_REQUIRED');
   return read(async db=>{
    const {rows}=await db.query(`SELECT registration_id AS "registrationId",
      album_id AS "albumId",album_copy_number AS "copyNumber",
      TRUE AS "verifiedRegistration"
      FROM public."Abum_Registration"
      WHERE registration_id=$1 AND registration_status='verified'`,[registrationId]);
    if(rows.length!==1)throw Error('VERIFIED_MICRO_REQUIRED');
    return rows[0];
   });
  },
  async readEligibleInventory({albumId,rarityTier,registrationId}={}){
   if(![albumId,rarityTier,registrationId].every(v=>typeof v==='string'&&v.trim()))throw Error('MACRO_INVENTORY_SCOPE_REQUIRED');
   return read(async db=>{
    const {rows:identity}=await db.query(`SELECT album_id FROM public."Abum_Registration"
      WHERE registration_id=$1 AND registration_status='verified'`,[registrationId]);
    if(identity.length!==1||identity[0].album_id!==albumId)throw Error('MACRO_INVENTORY_REGISTRATION_MISMATCH');
    const {rows:editions}=await db.query(`SELECT edition_code,distribution_enabled
      FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I'`);
    if(editions.length!==1)throw Error('MACRO_EDITION_REQUIRED');
    // Do not construct an optimistic snapshot while distribution is disabled.
    if(editions[0].distribution_enabled!==true)throw Error('MACRO_EDITION_NOT_ACTIVE');
    const {rows}=await db.query(`SELECT
      s.release_id::text AS supply_id,s.edition_code,s.rarity_tier AS supply_rarity,
      s.lifetime_max_supply,s.reserved_count,s.confirmed_count,
      r.id::text AS release_id,r.character,r.rarity_tier AS release_rarity,
      r.distribution_weight,r.activation_at AS release_activation,
      r.deactivation_at,r.album_scope,r.status AS release_status,
      r.distribution_enabled AS release_enabled,
      ch.id AS character_id,ch.master_collection,
      c.id::text AS collection_id,c.collection_code,c.activation_at AS collection_activation,
      c.status AS collection_status,c.distribution_enabled AS collection_enabled
      FROM ajine_private.mystery_release_supply s
      JOIN public."AJINE_Master_Releases" r ON r.id=s.release_id
      JOIN public."AJINE_Characters" ch ON ch.id=r.character
      JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
      WHERE s.edition_code='GLOBAL-MACRO-I' AND s.rarity_tier=$1
      ORDER BY s.release_id`,[rarityTier]);
    const releases=[],supplies=[],characters=[],collections=[];
    const charIds=new Set(),collectionIds=new Set();
    for(const row of rows){
     releases.push({id:row.release_id,character:row.character,rarity_tier:row.release_rarity,
       distribution_weight:row.distribution_weight,activation_at:row.release_activation?.toISOString?.()??row.release_activation,
       deactivation_at:row.deactivation_at?.toISOString?.()??row.deactivation_at,album_scope:row.album_scope,
       status:row.release_status,distribution_enabled:row.release_enabled});
     supplies.push({release_id:row.supply_id,edition_code:row.edition_code,rarity_tier:row.supply_rarity,
       lifetime_max_supply:row.lifetime_max_supply,reserved_count:row.reserved_count,confirmed_count:row.confirmed_count});
     if(!charIds.has(row.character_id)){charIds.add(row.character_id);characters.push({id:row.character_id,master_collection:row.master_collection});}
     if(!collectionIds.has(row.collection_id)){collectionIds.add(row.collection_id);collections.push({id:row.collection_id,
      collection_code:row.collection_code,activation_at:row.collection_activation?.toISOString?.()??row.collection_activation,
      status:row.collection_status,distribution_enabled:row.collection_enabled});}
    }
    return gatherMacroEligibleInventory({edition:editions[0],collections,characters,releases,supplies,now:now()});
   });
  }
 });
}
