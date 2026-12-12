// Read-only bridge from CONFIRMED global Mystery Card distribution to
// the original Arena Macro evidence boundary. This does not determine whether
// a rarity tier is a prize: winner policy must be independently approved.
// No distribution, no guessing a win/loss and no writes to the Arena outcomes table.
import pg from 'pg';

const nonempty=s=>typeof s==='string'&&s.trim().length>0;

export async function readConfirmedOriginalArenaMacroEvidence({
  registrationId,albumId,copyNumber
},{
  connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,
  clientFactory=options=>new pg.Client(options)
}={}) {
  if(![registrationId,albumId,copyNumber].every(nonempty))
    throw Error('MACRO_REGISTRATION_IDENTITY_REQUIRED');
  if(!connectionString)throw Error('CAMPAIGN_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  try{
    await db.query('BEGIN READ ONLY');
    const dbName=await db.query('SELECT current_database() AS name');
    if(dbName.rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
    const result=await db.query(`SELECT l.id AS "allocationId",
        l.registration_id AS "registrationId",l.album_id AS "albumId",
        l.copy_number AS "copyNumber",l.release_id AS "releaseId",
        l.rarity_tier AS "rarityTier",l.channel,
        l.mint_evidence_ref AS "mintEvidenceRef",l.confirmed_at AS "confirmedAt",
        s.rarity_tier AS "supplyRarityTier"
      FROM ajine_private.mystery_distribution_ledger l
      JOIN ajine_private.mystery_release_supply s ON s.release_id=l.release_id
      WHERE l.registration_id=$1 AND l.album_id=$2 AND l.copy_number=$3
        AND l.state='confirmed' AND l.channel='normal'`,
      [registrationId,albumId,copyNumber]);
    if(result.rows.length!==1)throw Error('ORIGINAL_MACRO_CONFIRMED_ASSIGNMENT_REQUIRED');
    const r=result.rows[0];
    if(r.registrationId!==registrationId||r.albumId!==albumId||r.copyNumber!==copyNumber||
       r.channel!=='normal'|| !nonempty(r.allocationId) ||
       !nonempty(r.releaseId)|| !nonempty(r.rarityTier)||
       r.rarityTier!==r.supplyRarityTier ||
       !nonempty(r.mintEvidenceRef)||!r.confirmedAt)
      throw Error('ORIGINAL_MACRO_CONFIRMATION_INCONSISTENT');
    return Object.freeze({
      schemaVersion:'arena.original-macro.confirmed-evidence.v1',
      registrationId,albumId,copyNumber,
      allocationId:r.allocationId,releaseId:r.releaseId,rarityTier:r.rarityTier,
      mintEvidenceRef:r.mintEvidenceRef,
      assignmentConfirmed:true,
      // Confirmed allocation is not itself proof of winning rarity status.
      won:null, winnerPolicyVerified:false,
      eligibleForFinalOutcome:false,
      inventoryChanged:false
    });
  }finally{
    await db.query('ROLLBACK').catch(()=>{});
    await db.end().catch(()=>{});
  }
}
