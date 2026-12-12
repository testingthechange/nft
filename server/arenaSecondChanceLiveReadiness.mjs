// Inspect persisted Arena drop records without selecting or issuing Second Chance IDs.
// Actual Micro and Macro outcomes are NOT currently stored alongside these records.
// Fail closed until finalized per-seat outcomes and registration joins are authoritative.
import pg from 'pg';

export async function inspectArenaSecondChanceReadiness(campaignId, {
  connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,
  clientFactory=options=>new pg.Client(options)
}={}) {
  if (!Number.isSafeInteger(campaignId) || campaignId<1) throw Error('ARENA_CAMPAIGN_ID_REQUIRED');
  if (!connectionString) throw Error('CAMPAIGN_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:10000});
  await db.connect();
  try {
    await db.query('BEGIN READ ONLY');
    const identity=await db.query('SELECT current_database() AS name');
    if(identity.rows[0]?.name!=='ajine_nft_postgres') throw Error('NFT_DATABASE_MISMATCH');
    const campaign=await db.query(
      'SELECT id,drop_execution_id,drop_execution_status,drop_verified_paid_quantity FROM public."AJINE_Campaigns" WHERE id=$1',
      [campaignId]);
    if(campaign.rows.length!==1) throw Error('ARENA_CAMPAIGN_NOT_FOUND');
    const c=campaign.rows[0];
    const snapshot=await db.query(
      'SELECT count(*)::integer AS records, count(DISTINCT purchase_slot)::integer AS distinct_seats, count(DISTINCT execution_id)::integer AS distinct_executions FROM ajine_private.arena_manufactured_cards WHERE campaign_id=$1',
      [campaignId]);
    const s=snapshot.rows[0];
    const sealed= c.drop_execution_status==='manufactured' &&
      !!c.drop_execution_id && s.records>0 &&
      s.records===s.distinct_seats && s.distinct_executions===1 &&
      c.drop_verified_paid_quantity===s.records;
    const executed=sealed ? await db.query(
      'SELECT count(*)::integer AS matched FROM ajine_private.arena_manufactured_cards WHERE campaign_id=$1 AND execution_id=$2',
      [campaignId,c.drop_execution_id]) : null;
    const dropVerified=sealed && executed?.rows[0]?.matched===s.records;
    return Object.freeze({
      campaignId,manufacturedRecords:s.records,distinctSeats:s.distinct_seats,
      dropVerified,
      // Manufacturing alone is not evidence of Micro/Macro win/loss.
      finalizedMicroMacroResultsAvailable:false,
      readyForSecondChanceSelection:false,
      status:'blocked',
      reason:dropVerified ? 'FINALIZED_MICRO_MACRO_RESULTS_NOT_CONNECTED' : 'ARENA_DROP_NOT_VERIFIED_MANUFACTURED',
      secondChanceIdsIssued:0,inventoryChanged:false
    });
  } finally {
    await db.query('ROLLBACK').catch(()=>{});
    await db.end();
  }
}
