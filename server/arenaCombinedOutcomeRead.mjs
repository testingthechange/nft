import pg from 'pg';

// Read-only bridge from the finalized Arena album/Micro and Macro outcome
// evidence. The underlying table is the one authoritative joint result.
// Its existence is not proof that the 7.8% campaign allocation was certified,
// or that winning mystery rarity has been assigned.
const valid=v=>typeof v==='string'&&v.trim().length>0;
export function createArenaCombinedOutcomeReader({
 connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,
 clientFactory=options=>new pg.Client(options)
}={}){
 return async function readArenaCombinedOutcome({registrationId}={}){
  if(!valid(registrationId))throw Error('COMBINED_REGISTRATION_REQUIRED');
  if(!connectionString)throw Error('COMBINED_OUTCOME_DATABASE_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  try{
   await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const {rows:identity}=await db.query('SELECT current_database() AS name');
   if(identity.length!==1||identity[0].name!=='ajine_nft_postgres')throw Error('COMBINED_DATABASE_MISMATCH');
   const {rows}=await db.query(`SELECT
     a.id::text AS "evidenceId", a.registration_id AS "registrationId",
     a.album_id AS "albumId", a.copy_number AS "copyNumber",
     a.campaign_id AS "campaignId", a.drop_execution_id::text AS "dropExecutionId",
     a.purchase_slot AS "purchaseSlot", a.micro_won AS "microWon",
     a.macro_won AS "macroWon", a.micro_evidence_ref AS "microEvidenceRef",
     a.macro_evidence_ref AS "macroEvidenceRef", a.verified_at AS "verifiedAt",
     r.registration_status AS "registrationStatus"
     FROM ajine_private.arena_finalized_rarity_outcomes a
     JOIN public."Abum_Registration" r ON r.registration_id=a.registration_id
       AND r.album_id=a.album_id AND r.album_copy_number=a.copy_number
     WHERE a.registration_id=$1 ORDER BY a.verified_at DESC LIMIT 2`,[registrationId]);
   if(rows.length!==1||rows[0].registrationStatus!=='verified')throw Error('FINALIZED_ALBUM_RESULT_REQUIRED');
   const a=rows[0];
   if(a.registrationId!==registrationId||!valid(a.albumId)||!valid(a.copyNumber)
    ||!valid(a.evidenceId)||!valid(a.dropExecutionId)
    ||!valid(a.microEvidenceRef)||!valid(a.macroEvidenceRef)
    ||typeof a.microWon!=='boolean'||typeof a.macroWon!=='boolean'
    ||!a.verifiedAt)throw Error('INVALID_FINALIZED_ALBUM_EVIDENCE');
   if(a.microWon&&a.macroWon)throw Error('DOUBLE_ORIGINAL_AWARD_CONFLICT');
   const result=Object.freeze({
    schemaVersion:'ajine.arena-combined-original-evidence.v1',
    registrationId,albumId:a.albumId,copyNumber:a.copyNumber,
    evidenceId:a.evidenceId,dropExecutionId:a.dropExecutionId,
    campaignId:a.campaignId,purchaseSlot:a.purchaseSlot,
    microWon:a.microWon,macroWon:a.macroWon,
    combinedWon:a.microWon||a.macroWon,
    microEvidenceRef:a.microEvidenceRef,macroEvidenceRef:a.macroEvidenceRef,
    evidenceVerified:true,combinedOddsBasisPoints:null,
    combinedOddsCertified:false,rarityFinalized:false,
    assignmentAuthorized:false,inventoryChanged:false
   });
   await db.query('COMMIT');
   return result;
  }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
  finally{await db.end().catch(()=>{});}
 };
}
