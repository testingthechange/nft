import {createHash} from 'node:crypto';
import {runExistingSandboxMockPull} from './mockExistingSandboxPull.mjs';
import {assembleSandboxMockProductArtwork} from '../productAssemblyBoard.mjs';

import {readDirectusDilutionAsset as readSandboxMockAsset} from './readDirectusDilutionAsset.mjs';
export {readDirectusDilutionAsset as readSandboxMockAsset} from './readDirectusDilutionAsset.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function runSandboxMockArtworkAssembly(state,{token,fetcher=fetch,random}={}){
 const {mockCards,...pull}=await runExistingSandboxMockPull(state,{random,includeMockCards:true});
 const pairs=new Map(),assets=new Map();
 async function asset(id,type,bytes){
  if(!assets.has(id))assets.set(id,await readSandboxMockAsset({id,type,expectedBytes:bytes,token,fetcher}));
  const a=assets.get(id);
  if(a.type!==type||a.bytes.length!==Number(bytes))throw Error('SANDBOX_ARTWORK_METADATA_CONFLICT');
  return a;
 }
 for(const release of state.releases){
  const [front,back]=await Promise.all([asset(release.front_artwork,release.front_type,release.front_bytes),asset(release.back_artwork,release.back_type,release.back_bytes)]);
  const pair={collectionCode:'SANDBOX-PHARAOHS',releaseCode:release.release_code,characterCode:release.character_code,collectionRarity:release.collection_rarity,
   macroIntakeRarity:'Common',frontArtwork:front.id,backArtwork:back.id,frontBytes:front.bytes,backBytes:back.bytes,frontSha256:front.sha256,backSha256:back.sha256};
  pair.pairSha256=sha(JSON.stringify([pair.collectionCode,pair.releaseCode,pair.characterCode,pair.collectionRarity,pair.frontArtwork,pair.backArtwork,pair.frontSha256,pair.backSha256]));
  pairs.set(release.release_code,pair);
 }
 const bySerial=new Map(mockCards.map(c=>[c.serial,c]));
 const assembled=[];
 for(const card of mockCards){
  const values={assignmentRef:card.serial,releaseId:card.releaseCode,characterCode:card.characterCode,rarityTier:card.collectionRarity,
   macroIntakeRarity:card.rarity,frontArtwork:card.frontArtwork,backArtwork:card.backArtwork};
  const board={mode:'mock_sandbox_projection',identity:{registrationId:'MOCK-REG-'+card.serial,albumId:'MOCK-ALBUM-SANDBOX',copyNumber:'MOCK-COPY-'+card.serial},
   groups:{macroMystery:Object.fromEntries(Object.entries(values).map(([key,value])=>[key,{status:'ready',value}]))}};
  const product=await assembleSandboxMockProductArtwork({board,readArtwork:async({releaseCode,serial})=>{
   const c=bySerial.get(serial),pair=pairs.get(releaseCode);
   if(!c||!pair||c.releaseCode!==releaseCode)throw Error('SANDBOX_MOCK_ARTWORK_NOT_BOUND_TO_DECLARED_SERIAL');
   return {...pair,cardSerialId:serial};
  }});
  if(product.mode!=='MOCK_ONLY'||product.artworkReady!==true||product.deliveryAuthorized!==false||product.minted!==false||
   product.mystery.assignmentRef!==card.serial||product.mystery.rarityTier!==card.collectionRarity||product.mystery.macroIntakeRarity!=='Common')throw Error('SANDBOX_MOCK_ASSEMBLY_FAILED');
  assembled.push(product);
 }
 if(assembled.length!==100||new Set(assembled.map(p=>p.mystery.assignmentRef)).size!==100||pairs.size!==5)throw Error('SANDBOX_ASSEMBLY_COUNT_MISMATCH');

 return {...pull,artworkBytesFetched:true,actualFilesFetched:assets.size,verifiedArtworkPairs:pairs.size,mockProductsAssembled:assembled.length,
  frontImagesAttached:assembled.length,backImagesAttached:assembled.length,assetSha256Verified:true,actualImageSignaturesVerified:true,
  imageVisuallyInspected:false,productAssemblyMode:'MOCK_ONLY',productionPullVerified:false,deliveryAuthorized:false,minted:false,
  pairs:[...pairs.values()].map(({characterCode,releaseCode,collectionRarity,pairSha256,frontSha256,backSha256,frontBytes,backBytes})=>({characterCode,releaseCode,collectionRarity,pairSha256,frontSha256,backSha256,frontBytes:frontBytes.length,backBytes:backBytes.length}))};
}
