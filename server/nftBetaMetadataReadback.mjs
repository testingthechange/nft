// Strict, read-only verification of the pinned NFT metadata before any mint.
// This function does NOT pin or invent IPFS content, authorize payment, or mint.
import {resolveBetaMetadataUrl} from './nftBetaMetadataUri.mjs';
const fields=['registrationId','albumId','copyNumber'];
export async function readVerifiedBetaMetadata({metadataUri,identity,expectedMystery=null,expectedEdition=null,expectedSecondChance,fetcher=fetch,gateway='https://ipfs.io'}={}){
 if(!identity||fields.some(k=>typeof identity[k]!=='string'||!identity[k].trim()))
   throw Error('METADATA_IDENTITY_REQUIRED');
 const v2=identity.albumId==='ALBUM-BETA-share_475784'&&Number(/^COPY-BETA-([1-9][0-9]*)$/.exec(identity.copyNumber)?.[1])>28;
 if(v2&&!expectedEdition)throw Error('MICRO_EDITION_READBACK_REQUIRED');
 const resolved=resolveBetaMetadataUrl(metadataUri,{gateway});
 const response=await fetcher(resolved.url,{
   method:'GET',headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)
 });
 if(!response.ok)throw Error('METADATA_IPFS_UNAVAILABLE');
 const length=Number(response.headers?.get?.('content-length')??0);
 if(length>65536)throw Error('METADATA_TOO_LARGE');
 const raw=await response.text();
 if(raw.length>65536)throw Error('METADATA_TOO_LARGE');
 let metadata;
 try{metadata=JSON.parse(raw);}catch{throw Error('METADATA_INVALID_JSON');}
 if(!metadata||typeof metadata!=='object'||Array.isArray(metadata))
   throw Error('METADATA_INVALID_JSON');
 if(fields.some(k=>metadata[k]!==identity[k]))throw Error('METADATA_COPY_IDENTITY_MISMATCH');
 if(typeof metadata.name!=='string'||!metadata.name.trim()||
    typeof metadata.description!=='string'||!metadata.description.trim())
   throw Error('METADATA_REQUIRED_FIELDS_MISSING');
 if(expectedEdition){
   const e=metadata.albumEdition;
   const keys=['number','quantity','copyNumber','backsideColor'];
   if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).length!==keys.length||keys.some(k=>e[k]!==expectedEdition[k]))throw Error('MICRO_EDITION_METADATA_MISMATCH');
 }
 if(expectedMystery){
   const m=metadata.mysteryCard;
   if(!m||Object.keys(m).length!==Object.keys(expectedMystery).length||Object.keys(expectedMystery).some(k=>m[k]!==expectedMystery[k]))throw Error('MYSTERY_METADATA_MISMATCH');
 }
 // An Arena PO explicitly expects either the confirmed bonus or no bonus.
 if(expectedSecondChance!==undefined){
  const b=metadata.secondChanceCard;
  if(expectedSecondChance===null?Object.hasOwn(metadata,'secondChanceCard'):
   (!b||Object.keys(b).length!==Object.keys(expectedSecondChance).length||Object.keys(expectedSecondChance).some(k=>b[k]!==expectedSecondChance[k])))throw Error('SECOND_CHANCE_METADATA_MISMATCH');
 }
 // No buyer ID, email, Stripe transaction or wallet secret may be pinned.
 if(['ownerId','registeredOwnerId','email','userEmail','paymentTransactionId','privateKey','stripeSessionId']
   .some(k=>Object.hasOwn(metadata,k)))throw Error('METADATA_PRIVATE_FIELD_FORBIDDEN');
 return Object.freeze({verified:true,source:resolved.source,metadataUri,
   registrationId:identity.registrationId,albumId:identity.albumId,copyNumber:identity.copyNumber});
}
