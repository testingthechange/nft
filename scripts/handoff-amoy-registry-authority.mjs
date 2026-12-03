// Operator-only authority handoff for the existing Polygon Amoy registry.
// Run on a trusted local machine. Never run from GitHub Actions or a web route.
// Changes ONLY the registry's Ownable authority, never ERC721 custody or transfer history.
import {Contract,JsonRpcProvider,Wallet,getAddress} from 'ethers';

const REGISTRY='0xe2114C4d103d620a716B9AFb6fa82bd1d317B45b';
const CUSTODY='0xA55bD5F6621B8cbe77C9FE62744a3d8779D23A39';
const TARGET='0x1cEd80FD7B7Fea620E3acC7C158CCaAdA1e89596';
const NFT='0xa8d7598d2be127727f15667f4f5b4773ff1ec361';
const abi=['function owner() view returns(address)',
 'function custody() view returns(address)','function nft() view returns(address)',
 'function transferOwnership(address newOwner)'];
const norm=x=>getAddress(x);

export async function handoffRegistryAuthority({env=process.env,provider:provided,WalletClass=Wallet,ContractClass=Contract}={}){
 const confirm='AUTHORIZE_AJINE_TRANSFER_SIGNER_ON_AMOY';
 if(env.AJINE_REGISTRY_HANDOFF_CONFIRM!==confirm)throw Error('HANDOFF_DISABLED');
 if(env.AJINE_REGISTRY_HANDOFF_TARGET!==TARGET)throw Error('HANDOFF_TARGET_NOT_CONFIRMED');
 if(env.AJINE_OWNERSHIP_AUTOMATION_ENABLED==='true')throw Error('AUTOMATION_MUST_REMAIN_DISABLED');
 if(!/^0x[0-9a-fA-F]{64}$/.test(env.AJINE_AMOY_MINT_PRIVATE_KEY||''))throw Error('LOCAL_CUSTODY_KEY_REQUIRED');
 if(!/^https:\/\//.test(env.POLYGON_AMOY_RPC_URL||''))throw Error('AMOY_RPC_REQUIRED');
 const provider=provided||new JsonRpcProvider(env.POLYGON_AMOY_RPC_URL);
 try{
  if((await provider.getNetwork()).chainId!==80002n)throw Error('WRONG_CHAIN');
  const wallet=new WalletClass(env.AJINE_AMOY_MINT_PRIVATE_KEY,provider);
  if(norm(wallet.address)!==norm(CUSTODY))throw Error('LOCAL_SIGNER_NOT_CUSTODY');
  const registry=new ContractClass(REGISTRY,abi,wallet);
  if(norm(await registry.custody())!==norm(CUSTODY)||norm(await registry.nft())!==norm(NFT))
   throw Error('REGISTRY_CONFIGURATION_MISMATCH');
  const existing=norm(await registry.owner());
  if(existing===norm(TARGET))return {ok:true,alreadyTransferred:true,registry:REGISTRY,owner:existing};
  if(existing!==norm(CUSTODY))throw Error('REGISTRY_OWNER_UNEXPECTED');
  const receipt=await (await registry.transferOwnership(TARGET)).wait(2);
  if(!receipt||receipt.status!==1)throw Error('REGISTRY_HANDOFF_RECEIPT_NOT_CONFIRMED');
  if(norm(await registry.owner())!==norm(TARGET))throw Error('REGISTRY_HANDOFF_READBACK_FAILED');
  return {ok:true,registry:REGISTRY,owner:TARGET,transactionHash:receipt.hash,historyPreserved:true,custodyUnchanged:true};
 }finally{if(!provided)provider.destroy();}
}
if(process.argv[1]?.endsWith('/handoff-amoy-registry-authority.mjs')){
 handoffRegistryAuthority().then(r=>console.log(JSON.stringify(r)))
 .catch(e=>{console.error('REGISTRY_HANDOFF_HELD',String(e.message||'UNKNOWN').slice(0,110));process.exitCode=1;});
}
