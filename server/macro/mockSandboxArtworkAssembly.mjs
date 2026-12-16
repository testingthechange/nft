import {createHash} from 'node:crypto';
import {runExistingSandboxMockPull} from './mockExistingSandboxPull.mjs';
import {assembleSandboxMockProductArtwork} from '../productAssemblyBoard.mjs';

const ORIGIN='https://directus-on-nft.onrender.com';
const MAX_BYTES=20*1024*1024;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const png=Buffer.from([137,80,78,71,13,10,26,10]);

function validImage(bytes,type){
 if(type==='image/png')return bytes.length>=45&&bytes.subarray(0,8).equals(png)&&bytes.readUInt32BE(8)===13&&bytes.toString('ascii',12,16)==='IHDR'&&
  bytes.readUInt32BE(16)>0&&bytes.readUInt32BE(20)>0&&bytes.readUInt32BE(bytes.length-12)===0&&bytes.toString('ascii',bytes.length-8,bytes.length-4)==='IEND';
 if(type==='image/jpeg')return bytes.length>8&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
 return false;
}
export async function readSandboxMockAsset({id,type,expectedBytes,token=process.env.AJINE_DIRECTUS_TOKEN||process.env.DIRECTUS_TOKEN,fetcher=fetch}={}){
 const size=Number(expectedBytes);
 if(!uuid.test(id||'')||!['image/png','image/jpeg'].includes(type)||!Number.isSafeInteger(size)||size<1||size>MAX_BYTES||!token)throw Error('SANDBOX_ARTWORK_FILE_OR_TOKEN_REQUIRED');
 const r=await fetcher(ORIGIN+'/assets/'+id,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok||r.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==type||!r.body)throw Error('SANDBOX_ARTWORK_HTTP_READ_FAILED:'+id);
 const reader=r.body.getReader(),chunks=[];let n=0;
 try{
  while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>size||n>MAX_BYTES)throw Error('SANDBOX_ARTWORK_SIZE_MISMATCH:'+id);chunks.push(Buffer.from(value));}
 }catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 const bytes=Buffer.concat(chunks,n);
 if(n!==size||!validImage(bytes,type))throw Error('SANDBOX_ARTWORK_BYTES_INVALID:'+id);
 return {id,type,bytes,sha256:sha(bytes)};
}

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
