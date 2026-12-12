// Read-only authoritative Arena Micro/Macro outcomes -> proposed Second Chance allocation.
// The verified registry is NOT populated by this reader. Fail closed until all seat
// outcomes exist and are linked to the same finalized Arena execution.
import pg from 'pg';
import {prepareArenaSecondChanceDrop} from './arenaSecondChanceDropConnection.mjs';

export async function readFinalizedArenaSecondChanceProposal(campaignId,{
  connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,
  clientFactory=options=>new pg.Client(options),
  secret=process.env.AJINE_SECOND_CHANCE_SELECTION_SECRET,
  directusOptions={}
}={}){
 if(!Number.isSafeInteger(campaignId)||campaignId<1)throw Error('ARENA_CAMPAIGN_ID_INVALID');
 if(!connectionString)throw Error('CAMPAIGN_DB_REQUIRED');
 const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
 await db.connect();
 try{
  await db.query('BEGIN READ ONLY');
  if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
  const crows=await db.query('SELECT id,drop_execution_id,drop_execution_status,drop_verified_paid_quantity FROM public."AJINE_Campaigns" WHERE id=$1',[campaignId]);
  if(crows.rows.length!==1)throw Error('ARENA_CAMPAIGN_NOT_FOUND');
  const c=crows.rows[0];
  if(c.drop_execution_status!=='manufactured'||!c.drop_execution_id||
     !Number.isSafeInteger(c.drop_verified_paid_quantity)||c.drop_verified_paid_quantity<1)
    throw Error('ARENA_DROP_NOT_FINAL');
  const data=await db.query(`SELECT m.purchase_slot AS "seatNumber",
    o.registration_id AS "registrationId",o.album_id AS "albumId",
    o.copy_number AS "copyNumber",o.micro_won AS "microWon",
    o.macro_won AS "macroWon",o.micro_evidence_ref AS "microEvidence",
    o.macro_evidence_ref AS "macroEvidence",o.verified_at AS "verifiedAt",
    o.id AS "outcomeId"
    FROM ajine_private.arena_manufactured_cards m
    LEFT JOIN ajine_private.arena_finalized_rarity_outcomes o
      ON o.campaign_id=m.campaign_id AND o.drop_execution_id=m.execution_id
      AND o.purchase_slot=m.purchase_slot
    WHERE m.campaign_id=$1 AND m.execution_id=$2
    ORDER BY m.purchase_slot`,[campaignId,c.drop_execution_id]);
  if(data.rows.length!==c.drop_verified_paid_quantity ||
     data.rows.some(r=>!r.outcomeId || !r.microEvidence || !r.macroEvidence || !r.verifiedAt ||
       typeof r.microWon!=='boolean'||typeof r.macroWon!=='boolean'))
    throw Error('ARENA_MICRO_MACRO_OUTCOMES_INCOMPLETE');
  const seats=data.rows.map(r=>({
    seatNumber:r.seatNumber,registrationId:r.registrationId,albumId:r.albumId,
    copyNumber:r.copyNumber,resultsFinalized:true,microWon:r.microWon,macroWon:r.macroWon
  }));
  // The adapter enforces identity integrity and obtains the actual Directus percent.
  return await prepareArenaSecondChanceDrop({
    drop:{source:'nft.verified-arena-drop-results',verified:true,finalized:true,
      campaignId,dropExecutionId:String(c.drop_execution_id),
      finalizedSeatCount:data.rows.length,seats},
    secret,directusOptions
  });
 }finally{
  await db.query('ROLLBACK').catch(()=>{});
  await db.end();
 }
}
