import {withMarketplaceDatabase} from './marketplacePersistence.mjs';

export async function previewHoldingRoomOutgoing(requestId){
 return withMarketplaceDatabase(async db=>{
  const {rows}=await db.query(`SELECT h.manifest,r.registration_id,r.copy_number,r.network,r.contract_address,r.token_id
   FROM ajine_private.export_holding_room h JOIN ajine_private.export_requests r ON r.id=h.request_id
   WHERE h.request_id=$1 AND h.status='pending' AND r.status='pending'`,[requestId]);
  if(rows.length!==1)throw Error('EXPORT_PREVIEW_HELD');
  const r=rows[0],m=r.manifest,n=m?.nftEvidence?.slots,c=m?.registrationEvidence?.slots;
  if(m?.complete!==false||m?.releaseEnabled!==false||m.copyNumber!==r.copy_number||c?.registrationId?.value!==r.registration_id||c?.copyNumber?.value!==r.copy_number||n?.network?.value!==r.network||n?.contractAddress?.value?.toLowerCase()!==r.contract_address.toLowerCase()||n?.tokenId?.value!==r.token_id)throw Error('EXPORT_PREVIEW_HELD');
  const project=(slots,keys)=>Object.fromEntries(keys.map(k=>{
   const s=slots?.[k];
   if(s?.status!=='ready'||typeof s.value!=='string'||!s.value.trim())throw Error('EXPORT_PREVIEW_INCOMPLETE');
   return [k,s.value];
  }));
  return {schema_version:1,request_id:requestId,source:'holding-room-1',destination:'holding-room-2',mode:'internal_test_preview',status:'pending',complete:false,delivery_enabled:false,execution_enabled:false,package:{...(m.mysteryCard?{mysteryCard:m.mysteryCard}:{}),registration:project(c,['registrationId','albumId','copyNumber','registrationDate','registrationStatus']),nft:project(n,['network','contractAddress','tokenId','mintTransactionHash','metadataUrl','mintConfirmationDate'])}};
 });
}
