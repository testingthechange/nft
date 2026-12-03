// Operator-only Polygon Amoy recording of ONE already released sandbox transfer.
// The signing key never belongs in Render's public market endpoint.
// An ambiguous broadcast is a reconciliation obligation; NEVER auto-resign/retry.
import {Contract,JsonRpcProvider,Wallet,AbiCoder,keccak256,toUtf8Bytes,Transaction,getAddress} from 'ethers';
import {createHmac,createHash,hkdfSync} from 'node:crypto';
import {withMarketplaceDatabase} from '../server/marketplacePersistence.mjs';
import {verifyTransferChainIdentity,DEPLOYED_TRANSFER_REGISTRY} from '../server/polygonTransferPreflight.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const abi=['function owner() view returns (address)','function recordTransfer(uint256,bytes32,bytes32,bytes32)','function recorded(bytes32) view returns (bool)','function latestCommitment(uint256) view returns (bytes32)','event OwnershipRecorded(uint256 indexed tokenId,bytes32 indexed transferRef,bytes32 previousCommitment,bytes32 newCommitment)'];
const hex=v=>/^0x[0-9a-f]{64}$/i.test(v||'');
function commitment({bidId,buyerId,previous,tokenId,env}){
 const root=env.AJINE_CUSTOMER_REGISTRY_KEY;
 if(!/^[a-f0-9]{64}$/i.test(root||''))throw Error('REGISTRY_SECRET_MISSING');
 const key=Buffer.from(hkdfSync('sha256',Buffer.from(root,'hex'),Buffer.from('AJINE-MARK-TRANSFER-v1'),Buffer.from('account-commitment'),32));
 const newCommitment='0x'+createHmac('sha256',key).update(JSON.stringify([bidId,buyerId,previous,tokenId])).digest('hex');
 const transferRef=keccak256(toUtf8Bytes('AJINE-AMOY-TRANSFER-v1:'+bidId));
 return {newCommitment,transferRef};
}
export async function recordOneTransfer(bidId,{env=process.env,provider:provided,dbRunner=withMarketplaceDatabase}={}){
 if(env.AJINE_AMOY_TRANSFER_EXECUTE!=='RECORD_ONE_AMOY_TRANSFER')throw Error('TRANSFER_EXECUTION_DISABLED');
 if(!uuid.test(bidId||''))throw Error('INVALID_BID_ID');
 if(env.AJINE_AMOY_BURN_ENABLED==='true'||env.AJINE_AMOY_MINT_ENABLED==='true')throw Error('SHARED_SIGNER_ACTIVE');
 if(!/^0x[0-9a-fA-F]{64}$/.test(env.AJINE_AMOY_TRANSFER_SIGNER_PRIVATE_KEY||''))throw Error('DEDICATED_TRANSFER_SIGNER_REQUIRED');
 const provider=provided||new JsonRpcProvider(env.POLYGON_AMOY_RPC_URL);
 try{
  if((await provider.getNetwork()).chainId!==80002n)throw Error('WRONG_CHAIN');
  const signer=new Wallet(env.AJINE_AMOY_TRANSFER_SIGNER_PRIVATE_KEY,provider);
  if(signer.address===getAddress(env.AJINE_AMOY_CUSTODY_ADDRESS))throw Error('TRANSFER_SIGNER_MUST_DIFFER_FROM_CUSTODY');
  const history=new Contract(DEPLOYED_TRANSFER_REGISTRY,abi,signer);
  if(getAddress(await history.owner())!==signer.address)throw Error('SIGNER_NOT_REGISTRY_OWNER');
  return await dbRunner(async db=>{
   // Session advisory lock protects this one record against two operators.
   const lockKey='ajine_amoy_transfer:'+bidId;
   const locked=(await db.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked',[lockKey])).rows[0]?.locked;
   if(locked!==true)throw Error('TRANSFER_OPERATOR_BUSY');
   try{
    const res=await db.query(`SELECT q.*,b.released_at,b.status AS bid_status,b.buyer_id AS actual_buyer,l.seller_id AS actual_seller,l.registration_id AS actual_registration,l.album_id AS actual_album,l.copy_number AS actual_copy
     FROM ajine_private.skin_lab_polygon_transfers q JOIN ajine_private.skin_lab_bids b ON b.id=q.bid_id
     JOIN ajine_private.skin_lab_listings l ON l.id=q.listing_id
     WHERE q.bid_id=$1`,[bidId]);
    const q=res.rows[0];
    if(!q||res.rowCount!==1||q.status!=='pending'||q.transaction_hash||q.token_id||!q.released_at||q.bid_status!=='accepted'||
       q.seller_id!==q.actual_seller||q.buyer_id!==q.actual_buyer||
       q.registration_id!==q.actual_registration||q.album_id!==q.actual_album||q.copy_number!==q.actual_copy)
      throw Error('TRANSFER_QUEUE_NOT_READY');
    const proof=await verifyTransferChainIdentity({albumId:q.album_id,copyNumber:q.copy_number,env,provider});
    const tokenId=proof.tokenId;
    const previous=proof.previousCommitment;
    const {newCommitment,transferRef}=commitment({bidId,buyerId:q.buyer_id,previous,tokenId,env});
    if(await history.recorded(transferRef))throw Error('TRANSFER_ALREADY_ON_CHAIN_RECONCILE');
    if(await history.latestCommitment(BigInt(tokenId))!==previous)throw Error('CHAIN_COMMITMENT_CHANGED');
    const nonce=await provider.getTransactionCount(signer.address,'latest');
    if(nonce!==await provider.getTransactionCount(signer.address,'pending'))throw Error('PENDING_SIGNER_TRANSACTION');
    const gas=(await history.recordTransfer.estimateGas(BigInt(tokenId),transferRef,previous,newCommitment))*120n/100n;
    const fee=await provider.getFeeData();
    const maxFee=fee.maxFeePerGas??fee.gasPrice;
    if(!maxFee||maxFee<=0n)throw Error('GAS_FEE_UNAVAILABLE');
    const priority=fee.maxPriorityFeePerGas??1000000000n;
    if(await provider.getBalance(signer.address)<gas*maxFee)throw Error('INSUFFICIENT_TESTNET_POL');
    const raw=await signer.signTransaction({to:DEPLOYED_TRANSFER_REGISTRY,chainId:80002,nonce,
     data:history.interface.encodeFunctionData('recordTransfer',[BigInt(tokenId),transferRef,previous,newCommitment]),
     value:0n,gasLimit:gas,type:2,maxFeePerGas:maxFee,maxPriorityFeePerGas:priority>maxFee?maxFee:priority});
    const transactionHash=Transaction.from(raw).hash.toLowerCase();
    if(!hex(transactionHash))throw Error('SIGNED_HASH_INVALID');
    // Durable signed hash is committed before any network broadcast; commit errors mean NO broadcast.
    await db.query('BEGIN');
    try{
     const changed=await db.query(`UPDATE ajine_private.skin_lab_polygon_transfers
      SET status='prepared',token_id=$2,transfer_ref=$3,previous_commitment=$4,new_commitment=$5,transaction_hash=$6
      WHERE bid_id=$1 AND status='pending' AND transaction_hash IS NULL RETURNING bid_id`,
      [bidId,tokenId,transferRef,previous,newCommitment,transactionHash]);
     if(changed.rowCount!==1)throw Error('TRANSFER_PREPARE_CONFLICT');
     await db.query('COMMIT');
    }catch(e){await db.query('ROLLBACK');throw e;}
    console.log(JSON.stringify({stage:'prepared',bidId,tokenId,transactionHash,registry:DEPLOYED_TRANSFER_REGISTRY,broadcast:false}));
    // An error here is NOT license to try again: inspect this exact hash on an explorer.
    try{
     const tx=await provider.broadcastTransaction(raw);
     if(tx.hash.toLowerCase()!==transactionHash)throw Error('BROADCAST_HASH_MISMATCH');
    }catch{console.error(JSON.stringify({stage:'reconciliation_required',transactionHash,bidId}));throw Error('BROADCAST_UNCERTAIN_RECONCILE_HASH');}
    console.log(JSON.stringify({stage:'submitted',bidId,transactionHash}));
    let receipt;
    try{
     receipt=await provider.waitForTransaction(transactionHash,2,120000);
     if(!receipt||receipt.status!==1||getAddress(receipt.to)!==getAddress(DEPLOYED_TRANSFER_REGISTRY))throw Error('RECEIPT_INVALID');
     const events=receipt.logs.map(log=>{try{return history.interface.parseLog(log)}catch{return null}}).filter(e=>e?.name==='OwnershipRecorded');
     if(events.length!==1||events[0].args.tokenId!==BigInt(tokenId)||events[0].args.transferRef!==transferRef||events[0].args.previousCommitment!==previous||events[0].args.newCommitment!==newCommitment)throw Error('TRANSFER_EVENT_MISMATCH');
     if(await history.recorded(transferRef)!==true||await history.latestCommitment(BigInt(tokenId))!==newCommitment)throw Error('CHAIN_READBACK_MISMATCH');
    }catch{console.error(JSON.stringify({stage:'reconciliation_required',transactionHash,bidId}));throw Error('TRANSFER_UNVERIFIED_RECONCILE_HASH');}
    const confirmed=await db.query(`UPDATE ajine_private.skin_lab_polygon_transfers
     SET status='confirmed',confirmed_at=now() WHERE bid_id=$1 AND status='prepared' AND transaction_hash=$2
     AND transfer_ref=$3 AND token_id=$4 RETURNING bid_id`,[bidId,transactionHash,transferRef,tokenId]);
    if(confirmed.rowCount!==1)throw Error('CHAIN_CONFIRMED_DATABASE_RECONCILIATION_REQUIRED');
    return {ok:true,confirmed:true,bidId,tokenId,transactionHash,registry:DEPLOYED_TRANSFER_REGISTRY};
   }finally{await db.query('SELECT pg_advisory_unlock(hashtext($1))',[lockKey]);}
  });
 }finally{if(!provided)provider.destroy();}
}
if(process.argv[1]&&process.argv[1].endsWith('/record-one-amoy-transfer.mjs')){
 recordOneTransfer(process.argv[2]).then(result=>console.log(JSON.stringify(result)))
 .catch(e=>{console.error('AMOY_TRANSFER_HELD',String(e.message||'UNKNOWN').slice(0,140));process.exitCode=1;});
}
