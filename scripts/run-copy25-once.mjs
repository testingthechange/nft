// One-shot sandbox transfer runner. No scheduled trigger; exactly one approved bid.
// A failed/ambiguous blockchain submission must be reconciled, NEVER retried blindly.
import {withMarketplaceDatabase} from '../server/marketplacePersistence.mjs';
import {recordOneTransfer} from './record-one-amoy-transfer.mjs';
import {preflightDirectusOwnership} from './preflight-directus-transfer.mjs';
import {writebackDirectusOwner} from './writeback-directus-transfer.mjs';

export const APPROVED_BID='245b210b-a46e-413b-9c5c-e37fd2dfaa33';
export async function runCopy25Once({env=process.env,dbRunner=withMarketplaceDatabase,record=recordOneTransfer,preflight=preflightDirectusOwnership,writeback=writebackDirectusOwner}={}){
 if(env.AJINE_COPY25_ONESHOT_CONFIRM!=='EXECUTE_COPY25_AMOY_TEST')throw Error('ONE_SHOT_CONFIRMATION_REQUIRED');
 if(env.AJINE_COPY25_ONESHOT_BID!==APPROVED_BID)throw Error('WRONG_TEST_BID');
 if(env.AJINE_OWNERSHIP_AUTOMATION_ENABLED!=='false')throw Error('SCHEDULED_AUTOMATION_MUST_BE_DISABLED');
 if(env.AJINE_AMOY_MINT_ENABLED==='true'||env.AJINE_AMOY_BURN_ENABLED==='true')throw Error('SHARED_SIGNER_ACTIVE');
 const rows=await dbRunner(async db=>(await db.query(`SELECT q.bid_id::text AS bid_id,q.registration_id,q.copy_number,q.status,q.transaction_hash,q.token_id,q.seller_id,q.buyer_id,b.released_at,b.held_at,b.payment_sent_at
 FROM ajine_private.skin_lab_polygon_transfers q
 JOIN ajine_private.skin_lab_bids b ON b.id=q.bid_id
 WHERE q.status='pending' AND q.transaction_hash IS NULL AND q.token_id IS NULL`)).rows);
 if(rows.length!==1||rows[0].bid_id!==APPROVED_BID||String(rows[0].registration_id)!=='25'||
    rows[0].copy_number!=='COPY-BETA-25'||rows[0].status!=='pending'||
    !rows[0].released_at||!rows[0].held_at||!rows[0].payment_sent_at||
    rows[0].seller_id===rows[0].buyer_id)throw Error('ONE_SHOT_QUEUE_NOT_READY');
 const signingEnv={...env,AJINE_AMOY_TRANSFER_EXECUTE:'RECORD_ONE_AMOY_TRANSFER'};
 const chain=await record(APPROVED_BID,{env:signingEnv,dbRunner});
 if(chain.confirmed!==true||chain.bidId!==APPROVED_BID)throw Error('CHAIN_CONFIRMATION_REQUIRED');
 const checked=await preflight(APPROVED_BID,{env});
 if(checked.ok!==true||checked.readOnly!==true||checked.polygonVerified!==true||
    checked.directusOwnerState!=='ready')throw Error('DIRECTUS_PREFLIGHT_REQUIRED');
 const writeEnv={...env,AJINE_DIRECTUS_OWNER_WRITE_CONFIRM:'TRANSFER_CONFIRMED_COPY',AJINE_DIRECTUS_OWNER_WRITE_BID:APPROVED_BID};
 const updated=await writeback(APPROVED_BID,{env:writeEnv});
 if(updated.updated!==true||updated.directusVerified!==true||updated.polygonVerified!==true)
  throw Error('DIRECTUS_WRITEBACK_NOT_VERIFIED');
 return {ok:true,bidId:APPROVED_BID,copyNumber:'COPY-BETA-25',polygonConfirmed:true,
  transactionHash:chain.transactionHash,directusVerified:true,updated:true};
}
if(process.argv[1]?.endsWith('/run-copy25-once.mjs')){
 runCopy25Once().then(x=>console.log('ONE_SHOT_COPY25_COMPLETE '+JSON.stringify(x)))
 .catch(e=>{console.error('ONE_SHOT_COPY25_HELD',String(e.message||'UNKNOWN').slice(0,140));process.exitCode=1;});
}
