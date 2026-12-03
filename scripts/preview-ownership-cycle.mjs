// Safe preview of the automation queue. No wallet key, no signing, and no writes.
import {withMarketplaceDatabase} from '../server/marketplacePersistence.mjs';
import {preflightDirectusOwnership} from './preflight-directus-transfer.mjs';

export async function previewOwnershipCycle({dbRunner=withMarketplaceDatabase,preflight=preflightDirectusOwnership,env=process.env}={}){
 const state=await dbRunner(async db=>{
  await db.query('BEGIN READ ONLY');
  try{
   const queued=(await db.query(`SELECT count(*)::int AS total FROM ajine_private.skin_lab_polygon_transfers
    WHERE status='pending' AND transaction_hash IS NULL AND token_id IS NULL`)).rows[0]?.total;
   const confirmed=(await db.query(`SELECT bid_id::text AS bid_id FROM ajine_private.skin_lab_polygon_transfers
    WHERE status='confirmed' AND transaction_hash IS NOT NULL AND confirmed_at IS NOT NULL
    ORDER BY confirmed_at ASC LIMIT 100`)).rows;
   return {queued,confirmed};
  }finally{await db.query('ROLLBACK');}
 });
 let ready=0,alreadyUpdated=0;
 for(const row of state.confirmed){
  const check=await preflight(row.bid_id,{env});
  if(!check.ok||check.polygonVerified!==true)throw Error('PREVIEW_CHAIN_UNVERIFIED');
  if(check.directusOwnerState==='ready')ready++;
  else if(check.directusOwnerState==='already_updated')alreadyUpdated++;
  else throw Error('PREVIEW_OWNER_CONFLICT');
 }
 return {ok:true,dryRun:true,readOnly:true,pendingPolygonTransfers:state.queued,
  confirmedAwaitingDirectus:ready,alreadySynchronized:alreadyUpdated,
  signerLoaded:false,transactionsSubmitted:0,ownershipWrites:0};
}
if(process.argv[1]?.endsWith('/preview-ownership-cycle.mjs')){
 previewOwnershipCycle().then(x=>console.log(JSON.stringify(x)))
 .catch(e=>{console.error('OWNERSHIP_PREVIEW_HELD',String(e.message||'UNKNOWN').slice(0,120));process.exitCode=1;});
}
