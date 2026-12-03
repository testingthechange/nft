// READ-ONLY preflight for a Polygon-confirmed marketplace transfer.
// No Directus writes and no new Render services.
import {withMarketplaceDatabase} from '../server/marketplacePersistence.mjs';
import {resolveLabClerkOwner} from '../server/encryptedCustomerRegistration.mjs';
import {inspectTransfer} from './inspect-one-amoy-transfer.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function preflightDirectusOwnership(bidId,{env=process.env,request=fetch,dbRunner=withMarketplaceDatabase,resolveOwner=resolveLabClerkOwner,inspect=inspectTransfer,includePrivateOwners=false}={}){
 if(!uuid.test(bidId||''))throw Error('INVALID_BID_ID');
 if(!env.AJINE_DIRECTUS_TOKEN)throw Error('DIRECTUS_TOKEN_MISSING');
 const rows=await dbRunner(async db=>(await db.query(`SELECT q.registration_id,q.album_id,q.copy_number,q.seller_id,q.buyer_id,
  q.status,q.transaction_hash,q.confirmed_at,b.released_at,b.status AS bid_status
  FROM ajine_private.skin_lab_polygon_transfers q
  JOIN ajine_private.skin_lab_bids b ON b.id=q.bid_id
  WHERE q.bid_id=$1`,[bidId])).rows);
 if(rows.length!==1)throw Error('TRANSFER_NOT_FOUND');
 const q=rows[0];
 if(q.status!=='confirmed'||!q.transaction_hash||!q.confirmed_at||!q.released_at||q.bid_status!=='accepted'||q.seller_id===q.buyer_id)throw Error('TRANSFER_NOT_CONFIRMED');
 const chain=await inspect(bidId,{env});
 if(chain.chain!=='verified'||chain.status!=='confirmed'||chain.transactionHash?.toLowerCase()!==q.transaction_hash.toLowerCase())throw Error('CHAIN_NOT_VERIFIED');
 const [sellerOwner,buyerOwner]=await Promise.all([resolveOwner(q.seller_id,{env,request}),resolveOwner(q.buyer_id,{env,request})]);
 if(sellerOwner===buyerOwner)throw Error('SAME_CLERK_OWNER');
 const params=new URLSearchParams({
  'filter[registration_id][_eq]':String(q.registration_id),
  fields:'registration_id,album_id,album_copy_number,registered_owner_id',
  limit:'2'
 });
 const url='https://directus-on-nft.onrender.com/items/Abum_Registration?'+params;
 const response=await request(url,{headers:{Authorization:'Bearer '+env.AJINE_DIRECTUS_TOKEN},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('DIRECTUS_READ_UNAVAILABLE');
 const data=(await response.json()).data;
 if(!Array.isArray(data)||data.length!==1)throw Error('DIRECTUS_REGISTRATION_AMBIGUOUS');
 const row=data[0];
 if(String(row.registration_id)!==String(q.registration_id)||row.album_id!==q.album_id||row.album_copy_number!==q.copy_number)throw Error('COPY_IDENTITY_MISMATCH');
 const state=row.registered_owner_id===sellerOwner?'ready':row.registered_owner_id===buyerOwner?'already_updated':'owner_conflict';
 if(state==='owner_conflict')throw Error('DIRECTUS_OWNER_CONFLICT');
 return {ok:true,readOnly:true,bidId,registrationId:q.registration_id,copyNumber:q.copy_number,
  polygonVerified:true,directusOwnerState:state,mayWrite:false,
  ...(includePrivateOwners?{sellerOwner,buyerOwner}:{} )};
}
if(process.argv[1]?.endsWith('/preflight-directus-transfer.mjs')){
 preflightDirectusOwnership(process.argv[2]).then(x=>console.log(JSON.stringify(x)))
 .catch(e=>{console.error('DIRECTUS_TRANSFER_PREFLIGHT_HELD',String(e.message||'UNKNOWN').slice(0,160));process.exitCode=1;});
}
