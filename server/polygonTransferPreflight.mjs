// Read-only Polygon Amoy provenance preflight. Never writes a transaction.
import {JsonRpcProvider,Contract,getAddress,AbiCoder,keccak256,ZeroHash} from 'ethers';
export const DEPLOYED_TRANSFER_REGISTRY='0xe2114C4d103d620a716B9AFb6fa82bd1d317B45b';
export const ORIGINAL_NFT='0xa8d7598d2be127727f15667f4f5b4773ff1ec361';
const nftAbi=['function tokenIdForCopy(string,string) view returns (uint256)','function copyKeyOfToken(uint256) view returns (bytes32)','function ownerOf(uint256) view returns (address)'];
const registryAbi=['function owner() view returns (address)','function nft() view returns (address)','function custody() view returns (address)','function recorded(bytes32) view returns (bool)','function latestCommitment(uint256) view returns (bytes32)'];
export async function verifyTransferChainIdentity({albumId,copyNumber,env=process.env,provider:provided}={}){
 if(!/^ALBUM-BETA-.+$/.test(albumId||'')||!/^COPY-BETA-[1-9][0-9]*$/.test(copyNumber||''))throw Error('INVALID_COPY_IDENTITY');
 const registry=getAddress(env.AJINE_AMOY_TRANSFER_REGISTRY||DEPLOYED_TRANSFER_REGISTRY);
 const nftAddress=getAddress(env.AJINE_AMOY_NFT_CONTRACT||ORIGINAL_NFT);
 const custody=getAddress(env.AJINE_AMOY_CUSTODY_ADDRESS);
 if(registry!==getAddress(DEPLOYED_TRANSFER_REGISTRY)||nftAddress!==getAddress(ORIGINAL_NFT))throw Error('UNEXPECTED_CONTRACT_ADDRESS');
 const provider=provided||new JsonRpcProvider(env.POLYGON_AMOY_RPC_URL);
 try{
  if((await provider.getNetwork()).chainId!==80002n)throw Error('WRONG_CHAIN');
  const nft=new Contract(nftAddress,nftAbi,provider),history=new Contract(registry,registryAbi,provider);
  if(getAddress(await history.nft())!==nftAddress||getAddress(await history.custody())!==custody)throw Error('REGISTRY_CONFIGURATION_MISMATCH');
  const tokenId=await nft.tokenIdForCopy(albumId,copyNumber);
  if(tokenId===0n)throw Error('COPY_NOT_MINTED');
  const expectedKey=keccak256(AbiCoder.defaultAbiCoder().encode(['string','string'],[albumId,copyNumber]));
  if(await nft.copyKeyOfToken(tokenId)!==expectedKey)throw Error('COPY_KEY_MISMATCH');
  if(getAddress(await nft.ownerOf(tokenId))!==custody)throw Error('NFT_NOT_IN_CUSTODY');
  const previousCommitment=await history.latestCommitment(tokenId);
  if(!/^0x[0-9a-f]{64}$/i.test(previousCommitment))throw Error('INVALID_CHAIN_COMMITMENT');
  return {verified:true,chainId:80002,registry,nftAddress,custody,tokenId:tokenId.toString(),previousCommitment};
 }finally{if(!provided)provider.destroy();}
}
