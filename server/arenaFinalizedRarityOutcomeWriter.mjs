// Guarded writer for separately finalized Micro/Macro evidence.
// Not called by the Arena scheduler. Trusted caller must establish producer
// authenticity and registration-to-seat ownership before invoking this method.
// Only writes the outcome registry; never draws or reserves Mystery inventory.
import pg from 'pg';
import {prepareFinalizedArenaRarityOutcome} from './arenaFinalizedRarityOutcomeIntake.mjs';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const compareFields=['registration_id','album_id','copy_number','micro_won','macro_won','micro_evidence_ref','macro_evidence_ref'];

export async function persistFinalizedArenaRarityOutcome(evidence,{
  connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,
  clientFactory=options=>new pg.Client(options)
}={}) {
  // Rebuild the validated record; do not accept arbitrary prevalidated payloads.
  const candidate=prepareFinalizedArenaRarityOutcome(evidence);
  if(!UUID.test(candidate.dropExecutionId))throw Error('ARENA_EXECUTION_UUID_REQUIRED');
  if(!connectionString)throw Error('CAMPAIGN_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  let started=false;
  try {
    await db.query('BEGIN');started=true;
    const database=await db.query('SELECT current_database() AS name');
    if(database.rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
    const campaign=await db.query(
      'SELECT drop_execution_id,drop_execution_status,drop_verified_paid_quantity FROM public."AJINE_Campaigns" WHERE id=$1 FOR UPDATE',
      [candidate.campaignId]);
    const c=campaign.rows[0];
    if(campaign.rows.length!==1 || c.drop_execution_status!=='manufactured' ||
       String(c.drop_execution_id)!==candidate.dropExecutionId ||
       !Number.isSafeInteger(c.drop_verified_paid_quantity) ||
       candidate.seatNumber>c.drop_verified_paid_quantity)
      throw Error('ARENA_EXECUTION_NOT_VERIFIED_FINAL');
    const seat=await db.query(
      'SELECT purchase_slot FROM ajine_private.arena_manufactured_cards WHERE campaign_id=$1 AND execution_id=$2 AND purchase_slot=$3 FOR UPDATE',
      [candidate.campaignId,candidate.dropExecutionId,candidate.seatNumber]);
    if(seat.rows.length!==1 || Number(seat.rows[0].purchase_slot)!==candidate.seatNumber)
      throw Error('ARENA_MANUFACTURED_SEAT_NOT_FOUND');

    // The unique campaign/execution/seat key ensures the first committed
    // evidence wins. Never overwrite or re-finalize an existing record.
    const values=[
      candidate.campaignId,candidate.dropExecutionId,candidate.seatNumber,
      candidate.registrationId,candidate.albumId,candidate.copyNumber,
      candidate.microWon,candidate.macroWon,candidate.microEvidenceRef,
      candidate.macroEvidenceRef
    ];
    const inserted=await db.query(`INSERT INTO ajine_private.arena_finalized_rarity_outcomes
      (campaign_id,drop_execution_id,purchase_slot,registration_id,album_id,
       copy_number,micro_won,macro_won,micro_evidence_ref,macro_evidence_ref,verified_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())
      ON CONFLICT (campaign_id,drop_execution_id,purchase_slot) DO NOTHING
      RETURNING id`,values);
    if(inserted.rows.length>1)throw Error('ARENA_OUTCOME_WRITE_INCONSISTENT');
    const record=await db.query(
      'SELECT id,registration_id,album_id,copy_number,micro_won,macro_won,micro_evidence_ref,macro_evidence_ref FROM ajine_private.arena_finalized_rarity_outcomes WHERE campaign_id=$1 AND drop_execution_id=$2 AND purchase_slot=$3',
      [candidate.campaignId,candidate.dropExecutionId,candidate.seatNumber]);
    if(record.rows.length!==1)throw Error('ARENA_OUTCOME_WRITE_MISSING');
    const actual=record.rows[0];
    const desired={
      registration_id:candidate.registrationId,album_id:candidate.albumId,
      copy_number:candidate.copyNumber,micro_won:candidate.microWon,
      macro_won:candidate.macroWon,micro_evidence_ref:candidate.microEvidenceRef,
      macro_evidence_ref:candidate.macroEvidenceRef
    };
    if(compareFields.some(field=>actual[field]!==desired[field]))
      throw Error('ARENA_OUTCOME_IMMUTABLE_CONFLICT');
    await db.query('COMMIT');started=false;
    return Object.freeze({
      status:'PASS',outcomeId:String(actual.id),written:inserted.rows.length===1,
      alreadyRecorded:inserted.rows.length===0,
      campaignId:candidate.campaignId,dropExecutionId:candidate.dropExecutionId,
      seatNumber:candidate.seatNumber,microWon:candidate.microWon,macroWon:candidate.macroWon,
      secondChanceAssigned:false,inventoryChanged:false
    });
  }catch(error){
    if(started)await db.query('ROLLBACK').catch(()=>{});
    throw error;
  }finally{await db.end().catch(()=>{});}
}
