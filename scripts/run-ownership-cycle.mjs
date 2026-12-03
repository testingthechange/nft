// Private, fail-closed orchestration of two already-tested transfer stages.
// No HTTP route and no secrets in source control. Run only from a trusted operator runner.
import {withMarketplaceDatabase} from '../server/marketplacePersistence.mjs';
import {processOneQueuedTransfer} from './process-amoy-transfer-queue.mjs';
import {preflightDirectusOwnership} from './preflight-directus-transfer.mjs';
import {writebackDirectusOwner} from './writeback-directus-transfer.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function runOwnershipCycle({env=process.env,dbRunner=withMarketplaceDatabase,
 process=processOneQueuedTransfer,preflight=preflightDirectusOwnership,writeback=writebackDirectusOwner}={}){
 if(env.AJINE_OWNERSHIP_AUTOMATION_ENABLED!=='true')throw Error('OWNERSHIP_AUTOMATION_DISABLED');
 if(env.AJINE_AMOY_TRANSFER_WORKER_ENABLED!=='true'||env.AJINE_AMOY_TRANSFER_EXECUTE!=='RECORD_ONE_AMOY_TRANSFER')throw Error('BLOCKCHAIN_EXECUTION_DISABLED');
 if(env.AJINE_AMOY_BURN_ENABLED==='true'||env.AJINE_AMOY_MINT_ENABLED==='true')throw Error('SHARED_SIGNER_ACTIVE');
 if(!env.AJINE_DIRECTUS_TOKEN)throw Error('DIRECTUS_TOKEN_MISSING');
 // A single execution can submit at most one new chain transaction.
 const blockchain=await process({env,dbRunner});
 if(blockchain.processed&&blockchain.confirmed!==true)throw Error('CHAIN_UNCONFIRMED_STOP');

 // Confirmed records may include an already-synchronized copy. Walk a bounded batch.
 // Each writeback still rechecks the chain, both parties and current Directus owner.
 const candidates=await dbRunner(async db=>(await db.query(`SELECT bid_id::text AS bid_id
  FROM ajine_private.skin_lab_polygon_transfers
  WHERE status='confirmed' AND transaction_hash IS NOT NULL AND confirmed_at IS NOT NULL
  ORDER BY confirmed_at ASC LIMIT 100`)).rows);
 for(const item of candidates){
  const bidId=item.bid_id;
  if(!uuid.test(bidId))throw Error('INVALID_CONFIRMED_BID_ID');
  const result=await preflight(bidId,{env});
  if(result.directusOwnerState==='already_updated')continue;
  if(result.directusOwnerState!=='ready'||result.polygonVerified!==true)throw Error('DIRECTUS_PREFLIGHT_NOT_READY');
  const writeEnv={...env,AJINE_DIRECTUS_OWNER_WRITE_CONFIRM:'TRANSFER_CONFIRMED_COPY',AJINE_DIRECTUS_OWNER_WRITE_BID:bidId};
  const written=await writeback(bidId,{env:writeEnv});
  if(written.updated!==true && written.alreadyUpdated!==true)throw Error('DIRECTUS_WRITE_UNCONFIRMED');
  return {ok:true,blockchain,owner:{bidId,verified:true,updated:written.updated===true}};
 }
 return {ok:true,blockchain,owner:{updated:false,reason:'no_unsynchronized_confirmed_transfer'}};
}
if(process.argv[1]?.endsWith('/run-ownership-cycle.mjs')){
 runOwnershipCycle().then(result=>console.log(JSON.stringify(result)))
  .catch(e=>{console.error('OWNERSHIP_CYCLE_HELD',String(e.message||'UNKNOWN').slice(0,160));process.exitCode=1;});
}
