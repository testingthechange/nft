// Read-only investigation of a prepared/confirmed transfer; never resubmits.
import {JsonRpcProvider,Contract,getAddress} from 'ethers';
import {withMarketplaceDatabase} from '../server/marketplacePersistence.mjs';
import {DEPLOYED_TRANSFER_REGISTRY} from '../server/polygonTransferPreflight.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function inspectTransfer(bidId,{env=process.env}={}){
 if(!uuid.test(bidId||''))throw Error('INVALID_BID_ID');
 const q=await withMarketplaceDatabase(async db=>(await db.query('SELECT bid_id,status,token_id,transfer_ref,previous_commitment,new_commitment,transaction_hash,confirmed_at FROM ajine_private.skin_lab_polygon_transfers WHERE bid_id=$1',[bidId])).rows[0]);
 if(!q)throw Error('TRANSFER_NOT_FOUND');
 if(!q.transaction_hash)return {bidId,status:q.status,chain:'not_submitted',safeToRetry:false};
 const provider=new JsonRpcProvider(env.POLYGON_AMOY_RPC_URL);
 try{
  if((await provider.getNetwork()).chainId!==80002n)throw Error('WRONG_CHAIN');
  const receipt=await provider.getTransactionReceipt(q.transaction_hash);
  if(!receipt)return {bidId,status:q.status,chain:'receipt_not_found',transactionHash:q.transaction_hash,safeToRetry:false};
  const abi=['function recorded(bytes32) view returns(bool)','function latestCommitment(uint256) view returns(bytes32)','event OwnershipRecorded(uint256 indexed tokenId,bytes32 indexed transferRef,bytes32 previousCommitment,bytes32 newCommitment)'];
  const c=new Contract(DEPLOYED_TRANSFER_REGISTRY,abi,provider);
  const logs=receipt.logs.filter(l=>getAddress(l.address)===getAddress(DEPLOYED_TRANSFER_REGISTRY)).map(l=>{try{return c.interface.parseLog(l)}catch{return null}}).filter(l=>l?.name==='OwnershipRecorded');
  const matches=logs.length===1&&logs[0].args.tokenId===BigInt(q.token_id)&&logs[0].args.transferRef===q.transfer_ref&&logs[0].args.previousCommitment===q.previous_commitment&&logs[0].args.newCommitment===q.new_commitment;
  const confirmed=receipt.status===1&&matches&&await c.recorded(q.transfer_ref)===true&&await c.latestCommitment(BigInt(q.token_id))===q.new_commitment;
  return {bidId,status:q.status,chain:confirmed?'verified':'not_verified',confirmations:await receipt.confirmations(),transactionHash:q.transaction_hash,safeToRetry:false};
 }finally{provider.destroy();}
}
if(process.argv[1]&&process.argv[1].endsWith('/inspect-one-amoy-transfer.mjs'))
 inspectTransfer(process.argv[2]).then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error('TRANSFER_INSPECTION_FAILED',e.message);process.exitCode=1;});
