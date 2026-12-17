import pg from 'pg';
import {Contract,JsonRpcProvider,Wallet,getAddress,formatEther} from 'ethers';
import {classifyHeldArenaMint,arenaMintFailureCode} from '../server/arenaMintReconciliation.mjs';

const env=process.env;
const [share,...args]=process.argv.slice(2);
const apply=args.length===1&&args[0]==='--apply';
if(!/^share_[0-9]+$/.test(share??'')||(args.length&&!apply))throw Error('USAGE_SHARE_AND_OPTIONAL_APPLY');
if(apply&&(env.AJINE_CONFIRM_ARENA_MINT_RECONCILIATION!=='YES'||env.AJINE_ALBUM_ARENA_MINT_SHARE!==share||env.AJINE_ARENA_MACRO_PO_SHARE!==share||
 !['AJINE_ALBUM_ARENA_MINT_ENABLED','AJINE_BETA_MINT_ENDPOINT_ENABLED','AJINE_AMOY_MINT_ENABLED','AJINE_BETA_MINT_DELIVERY_READY','AJINE_ARENA_PERMANENT_DELIVERY_ENABLED'].every(k=>env[k]==='true')))throw Error('RECOVERY_SCOPE_AND_EXISTING_MINT_GUARDS_REQUIRED');
const connectionString=env.AJINE_CAMPAIGN_DATABASE_URL||env.DATABASE_URL;
if(!connectionString||!env.POLYGON_AMOY_RPC_URL)throw Error('NFT_DATABASE_AND_POLYGON_AMOY_RPC_REQUIRED');
const address=getAddress('0xa8d7598d2be127727f15667f4f5b4773ff1ec361');
if((apply&&!env.AJINE_AMOY_NFT_CONTRACT)||(env.AJINE_AMOY_NFT_CONTRACT&&getAddress(env.AJINE_AMOY_NFT_CONTRACT)!==address))throw Error('BURNABLE_CONTRACT_REQUIRED');
const albumId='ALBUM-BETA-'+share;
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:15000});
const provider=new JsonRpcProvider(env.POLYGON_AMOY_RPC_URL);
const contract=new Contract(address,[
 'function owner() view returns(address)',
 'function tokenIdForCopy(string,string) view returns(uint256)',
 'function mintBetaCopy(address,string,string,string) returns(uint256)'
],provider);
let resumed=0;
try{
 await db.connect();
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 // Both normal Arena and Standard mint workers use this same session lock.
 if(apply&&!(await db.query('SELECT pg_try_advisory_lock(183725,330) AS acquired')).rows[0]?.acquired)throw Error('MINT_WORKER_BUSY_TRY_LATER');
 if(!apply)await db.query('BEGIN READ ONLY');
 const {rows}=await db.query("SELECT registration_id::text,album_id,copy_number,status,transaction_hash,token_id FROM ajine_private.album_arena_mint_attempts WHERE album_id=$1 AND status='reconciliation_required' ORDER BY registration_id",[albumId]);
 if(!apply)await db.query('ROLLBACK');
 if((await provider.getNetwork()).chainId!==80002n||await provider.getCode(address)==='0x')throw Error('AMOY_CONTRACT_NOT_VERIFIED');
 const owner=getAddress(await contract.owner());
 const custody=env.AJINE_AMOY_CUSTODY_ADDRESS?getAddress(env.AJINE_AMOY_CUSTODY_ADDRESS):null;
 if(apply&&(!custody||new Wallet(env.AJINE_AMOY_MINT_PRIVATE_KEY).address!==owner))throw Error('MINT_SIGNER_OR_CUSTODY_MISMATCH');
 const nonces=async()=>({
  latestNonce:await provider.send('eth_getTransactionCount',[owner,'latest']),
  pendingNonce:await provider.send('eth_getTransactionCount',[owner,'pending'])
 });
 async function inspect(row){
  if(row.album_id!==albumId||!/^COPY-BETA-[1-9][0-9]*$/.test(row.copy_number)||!(/^[1-9][0-9]*$/.test(row.registration_id)))throw Error('RECOVERY_ROW_IDENTITY_INVALID');
  const height=await provider.getBlockNumber();
  if(height<2)throw Error('AMOY_BLOCK_HEIGHT_INVALID');
  const [latestToken,confirmedToken,nonce]=await Promise.all([
   contract.tokenIdForCopy(row.album_id,row.copy_number,{blockTag:'latest'}),
   contract.tokenIdForCopy(row.album_id,row.copy_number,{blockTag:height-2}),
   nonces()
  ]);
  return classifyHeldArenaMint(row,{latestToken,confirmedToken,...nonce});
 }
 async function funding(row){
  const balance=await provider.getBalance(owner);
  if(!custody||!row)return {balance:formatEther(balance),estimated:false,ready:false,code:!custody?'CUSTODY_ADDRESS_REQUIRED':'NO_UNMINTED_COPY'};
  try{
   const fees=await provider.getFeeData(),price=fees.maxFeePerGas??fees.gasPrice;
   if(price==null||price<=0n)throw Error('MINT_FEE_UNAVAILABLE');
   const uri='https://ajine-nft-api.onrender.com/beta/block-radius-copy/'+row.registration_id+'.json';
   const data=contract.interface.encodeFunctionData('mintBetaCopy',[custody,row.album_id,row.copy_number,uri]);
   const gas=await provider.estimateGas({from:owner,to:address,data});
   const reserve=gas*price;
   return {balance:formatEther(balance),estimated:true,estimatedMaximumPerMint:formatEther(reserve),ready:balance>=reserve,code:balance>=reserve?'READY':'INSUFFICIENT_FUNDS'};
  }catch(error){return {balance:formatEther(balance),estimated:false,ready:false,code:arenaMintFailureCode(error)};}
 }
 const counts={};
 const unminted=[];
 for(const row of rows){
  const status=await inspect(row);
  counts[status]=(counts[status]??0)+1;
  if(status==='unminted')unminted.push(row);
 }
 const funds=await funding(unminted[0]);
 console.log(JSON.stringify({apply,albumId,chainId:80002,held:rows.length,states:counts,funding:funds,mintSubmitted:false,inventoryChanged:false,journalChanged:false}));
 if(!apply||rows.length===0)process.exitCode=0;
 else{
  // Positive/uncertain chain evidence or a recorded proof requires the existing
  // no-mint verified-return recovery path, never a fresh submission.
  if(unminted.length!==rows.length||!funds.ready)throw Error('RECOVERY_AUDIT_NOT_CLEAR');
  const {executeArenaMint}=await import('../server/albumArenaMintExecution.mjs');
  for(const row of unminted){
   const result=await executeArenaMint(db,{registrationId:row.registration_id,env,resumeHeld:true,
    confirmUnminted:async p=>p.registrationId===row.registration_id&&p.albumId===row.album_id&&p.copyNumber===row.copy_number&&await inspect(row)==='unminted'&&(await funding(row)).ready});
   if(result.status!=='stored')throw Error('RECOVERY_ATTEMPT_HELD_STOP');
   resumed++;
   console.log(JSON.stringify({reconciled:resumed,remaining:unminted.length-resumed,status:'stored'}));
  }
 }
}catch(error){
 console.error(JSON.stringify({code:arenaMintFailureCode(error),resumed,stopped:true,inventoryChanged:false,journalChanged:false}));
 process.exitCode=1;
}finally{provider.destroy();await db.end().catch(()=>{});}
