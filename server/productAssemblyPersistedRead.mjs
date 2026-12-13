import pg from 'pg';
import {assembleProduct} from './productAssemblyBoard.mjs';

// Private, read-only input adapter. No public route, generator call, or supply writes.
// Macro confirmation remains a separate privileged operation.
export async function readPersistedProductAssembly({registrationId,connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,clientFactory=options=>new pg.Client(options)}={}){
 if(typeof registrationId!=='string'||!registrationId.trim())throw Error('ASSEMBLY_REGISTRATION_REQUIRED');
 if(!connectionString)throw Error('ASSEMBLY_DATABASE_REQUIRED');
 const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
 await db.connect();
 try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const dbName=await db.query('SELECT current_database() AS name');
  if(dbName.rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
  const reg=await db.query(`SELECT r.registration_id AS "registrationId",r.album_id AS "albumId",r.album_copy_number AS "copyNumber",
   EXISTS(SELECT 1 FROM public."NFT_Registry" n
      WHERE n.album_registration_link=r.id AND n.registration_id=r.registration_id
       AND n.mint_status='minted' AND NULLIF(n.transaction_hash,'') IS NOT NULL) AS "nftConfirmed"
   FROM public."Abum_Registration" r
   WHERE r.registration_id=$1 AND r.registration_status='verified'`,[registrationId]);
  if(reg.rows.length!==1)throw Error('VERIFIED_MICRO_REQUIRED');
  const micro={...reg.rows[0],verifiedRegistration:true};
  const rows=await db.query(`SELECT r.registration_id AS "registrationId",a.album_id AS "albumId",a.copy_number AS "copyNumber",
    r.assignment_ref::text AS "assignmentRef",r.release_id::text AS "releaseId",
    r.rarity_tier AS "rarityTier",
    COALESCE(root.character_code,dil.character_code) AS "characterCode"
   FROM ajine_private.macro_reservations r
   JOIN ajine_private.macro_award_decisions a
    ON a.registration_id=r.registration_id AND a.generator_source=r.generator_source
   LEFT JOIN ajine_private.macro_root_release_identity root ON root.release_id=r.release_id
   LEFT JOIN ajine_private.macro_dilution_batch_releases dil ON dil.release_id=r.release_id
   WHERE r.registration_id=$1 AND r.generator_source='original_mystery'
    AND r.status='confirmed' AND r.assignment_ref IS NOT NULL
    AND r.rarity_tier=COALESCE(a.rarity_tier,'Common')`,[registrationId]);
  if(rows.rows.length>1)throw Error('MULTIPLE_ORIGINAL_MYSTERIES');
  const macro=rows.rows[0]?{...rows.rows[0],confirmed:true}:null;
  const result=assembleProduct({micro,macro});
  await db.query('COMMIT');
  return {...result,schemaVersion:'ajine.product-assembly.persisted.v1',inventoryChanged:false};
 }finally{
  await db.query('ROLLBACK').catch(()=>{});
  await db.end().catch(()=>{});
 }
}
