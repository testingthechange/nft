// Explicit operator-only deployment on Polygon Amoy. Never rebroadcast an uncertain transaction.
import {Contract,ContractFactory,JsonRpcProvider,FetchRequest,Wallet,getAddress,getCreateAddress,keccak256,formatEther} from 'ethers';
import {compileOwnershipTransferRegistry} from './compile-ownership-transfer-registry.mjs';
async function main(){
 if(process.env.AJINE_AMOY_TRANSFER_DEPLOY_CONFIRM!=='DEPLOY_AMOY_TRANSFER_REGISTRY')throw Error('EXPLICIT_DEPLOY_CONFIRMATION_REQUIRED');
 const rpc=process.env.POLYGON_AMOY_RPC_URL,key=process.env.AJINE_AMOY_MINT_PRIVATE_KEY;
 if(!rpc||!key)throw Error('RPC_AND_SIGNER_REQUIRED');
 const nftAddress=getAddress(process.env.AJINE_AMOY_NFT_CONTRACT),custody=getAddress(process.env.AJINE_AMOY_CUSTODY_ADDRESS);
 if(nftAddress.toLowerCase()!=='0xa8d7598d2be127727f15667f4f5b4773ff1ec361')throw Error('EXPECTED_ORIGINAL_NFT_CONTRACT_REQUIRED');
 const req=new FetchRequest(rpc);req.timeout=15000;
 const provider=new JsonRpcProvider(req,{name:'polygon-amoy',chainId:80002},{staticNetwork:true,batchMaxCount:1});
 try{
  if(BigInt(await provider.send('eth_chainId',[]))!==80002n)throw Error('WRONG_CHAIN');
  if(await provider.getCode(nftAddress)==='0x')throw Error('NFT_CONTRACT_NOT_DEPLOYED');
  const wallet=new Wallet(key,provider);
  if(wallet.address!==custody)throw Error('CUSTODY_SIGNER_MISMATCH');
  const nonce=await provider.getTransactionCount(wallet.address,'latest');
  if(nonce!==await provider.getTransactionCount(wallet.address,'pending'))throw Error('PENDING_SIGNER_TRANSACTION_RECONCILE_FIRST');
  const predicted=getCreateAddress({from:wallet.address,nonce});
  if(await provider.getCode(predicted)!=='0x')throw Error('PREDICTED_CONTRACT_ALREADY_DEPLOYED');
  const {abi,bytecode}=compileOwnershipTransferRegistry();
  const factory=new ContractFactory(abi,'0x'+bytecode,wallet);
  const draft=await factory.getDeployTransaction(wallet.address,nftAddress,custody);
  const gas=(await provider.estimateGas({...draft,from:wallet.address}))*120n/100n;
  const fees=await provider.getFeeData(),maxFee=fees.maxFeePerGas??fees.gasPrice;
  if(maxFee==null||maxFee<=0n)throw Error('GAS_FEE_UNAVAILABLE');
  const priority=fees.maxPriorityFeePerGas??1_000_000_000n;
  if(await provider.getBalance(wallet.address)<gas*maxFee)throw Error('INSUFFICIENT_GAS_FUNDS');
  const raw=await wallet.signTransaction({to:null,data:draft.data,value:0n,chainId:80002,nonce,gasLimit:gas,type:2,maxFeePerGas:maxFee,maxPriorityFeePerGas:priority>maxFee?maxFee:priority});
  const hash=keccak256(raw);
  console.log(JSON.stringify({stage:'prepared',transactionHash:hash,predictedContract:predicted,nonce,maxGasCostPOL:formatEther(gas*maxFee),broadcast:false,instruction:'Save hash before proceeding; never retry blindly.'}));
  try{await provider.broadcastTransaction(raw);}
  catch{console.error(JSON.stringify({stage:'broadcast_uncertain',transactionHash:hash,predictedContract:predicted,instruction:'Check Amoy explorer before any retry.'}));process.exitCode=1;return;}
  console.log(JSON.stringify({stage:'submitted',transactionHash:hash,predictedContract:predicted}));
  let receipt;
  try{receipt=await provider.waitForTransaction(hash,2,120000);}
  catch{console.error(JSON.stringify({stage:'confirmation_uncertain',transactionHash:hash,instruction:'Reconcile on explorer before retry.'}));process.exitCode=1;return;}
  if(!receipt||receipt.status!==1||!receipt.contractAddress)throw Error('DEPLOY_FAILED_CHECK_HASH_'+hash);
  const address=getAddress(receipt.contractAddress);
  if(address!==getAddress(predicted)||await provider.getCode(address)==='0x')throw Error('DEPLOYMENT_IDENTITY_MISMATCH');
  const c=new Contract(address,abi,provider);
  if(getAddress(await c.owner())!==wallet.address||getAddress(await c.nft())!==nftAddress||getAddress(await c.custody())!==custody)throw Error('DEPLOYMENT_READBACK_MISMATCH');
  console.log(JSON.stringify({ok:true,deployed:true,chainId:80002,registry:address,originalNft:nftAddress,custody,transactionHash:hash,transferRecorded:false}));
 }finally{provider.destroy();}
}
main().catch(e=>{console.error('TRANSFER_REGISTRY_DEPLOY_FAILED',String(e?.shortMessage??e?.message??'unknown').slice(0,220));process.exitCode=1;});
