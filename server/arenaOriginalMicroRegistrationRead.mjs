// Read-only Micro identity bridge. A verified album registration supplies the
// original copy number, NOT a copy-number prize decision. The Layer 1 evaluator
// remains a design preview; a future finalized Micro engine must supply 'won'.
// No writes, no rarity evaluation, no Second Chance issuance.
import pg from 'pg';

const nonempty=v=>typeof v==='string'&&v.trim().length>0;

export async function readVerifiedOriginalArenaMicroIdentity({
  registrationId,albumId,copyNumber
},{
  connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,
  clientFactory=options=>new pg.Client(options)
}={}){
  if(![registrationId,albumId,copyNumber].every(nonempty))
    throw Error('MICRO_REGISTRATION_IDENTITY_REQUIRED');
  if(!connectionString)throw Error('CAMPAIGN_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  try{
    await db.query('BEGIN READ ONLY');
    const name=await db.query('SELECT current_database() AS name');
    if(name.rows[0]?.name!=='ajine_nft_postgres')
      throw Error('NFT_DATABASE_MISMATCH');
    const result=await db.query(`SELECT registration_id AS "registrationId",
        album_id AS "albumId",album_copy_number AS "copyNumber",
        registration_status AS "registrationStatus",
        id AS "registrationRecordId"
      FROM public."Abum_Registration"
      WHERE registration_id=$1 AND album_id=$2 AND album_copy_number=$3
        AND registration_status='verified'`,
      [registrationId,albumId,copyNumber]);
    if(result.rows.length!==1)
      throw Error('ORIGINAL_MICRO_VERIFIED_REGISTRATION_REQUIRED');
    const r=result.rows[0];
    if(r.registrationId!==registrationId||r.albumId!==albumId||
       r.copyNumber!==copyNumber||r.registrationStatus!=='verified'||
       !Number.isSafeInteger(Number(r.registrationRecordId))||
       Number(r.registrationRecordId)<1)
      throw Error('ORIGINAL_MICRO_REGISTRATION_MISMATCH');
    return Object.freeze({
      schemaVersion:'arena.original-micro.verified-identity.v1',
      registrationId,albumId,copyNumber,
      registrationRecordId:Number(r.registrationRecordId),
      verifiedRegistration:true,
      microResultFinalized:false,
      won:null,
      eligibleForFinalOutcome:false,
      inventoryChanged:false
    });
  } finally{
    await db.query('ROLLBACK').catch(()=>{});
    await db.end().catch(()=>{});
  }
}
