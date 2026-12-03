// Dedicated scheduled worker for the testnet transfer outbox.
// Run on a private cron/background service, never inside the public API process.
// Executes at most one pending transfer per invocation; any ambiguity requires manual reconciliation.
import {withMarketplaceDatabase} from '../server/marketplacePersistence.mjs';
import {recordOneTransfer} from './record-one-amoy-transfer.mjs';

export async function processOneQueuedTransfer({env=process.env,dbRunner=withMarketplaceDatabase,record=recordOneTransfer}={}){
 if(env.AJINE_AMOY_TRANSFER_WORKER_ENABLED!=='true')throw Error('TRANSFER_WORKER_DISABLED');
 if(env.AJINE_AMOY_TRANSFER_EXECUTE!=='RECORD_ONE_AMOY_TRANSFER')throw Error('TRANSFER_EXECUTION_DISABLED');
 if(env.AJINE_AMOY_BURN_ENABLED==='true'||env.AJINE_AMOY_MINT_ENABLED==='true')throw Error('SHARED_SIGNER_ACTIVE');
 // Pending records contain no prepared hash. The recorder durably stores the hash before broadcasting.
 // Prepared/ambiguous records are deliberately excluded; they require read-only reconciliation.
 const rows=await dbRunner(async db=>(await db.query(`SELECT bid_id::text AS bid_id FROM ajine_private.skin_lab_polygon_transfers
  WHERE status='pending' AND transaction_hash IS NULL AND token_id IS NULL
  ORDER BY created_at ASC LIMIT 1`)).rows);
 if(!rows.length)return {ok:true,queued:0,processed:0};
 const bidId=rows[0].bid_id;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bidId))throw Error('INVALID_QUEUE_BID_ID');
 const result=await record(bidId,{env,dbRunner});
 return {ok:true,queued:1,processed:1,bidId,tokenId:result.tokenId,transactionHash:result.transactionHash,confirmed:result.confirmed};
}
if(process.argv[1]?.endsWith('/process-amoy-transfer-queue.mjs')){
 processOneQueuedTransfer().then(r=>console.log(JSON.stringify(r)))
  .catch(e=>{console.error('AMOY_QUEUE_WORKER_HELD',String(e.message||'UNKNOWN').slice(0,160));process.exitCode=1;});
}
