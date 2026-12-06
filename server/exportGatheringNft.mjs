import {withMarketplaceDatabase} from './marketplacePersistence.mjs';
export async function readExportNftSlots(b){
 return withMarketplaceDatabase(async db=>{
  const {rows}=await db.query(`SELECT r.registration_id,r.album_id,r.album_copy_number,r.registration_status,n.contract_address,n.token_id,n.polygon_network,n.owner_wallet,n.mint_status,n.transaction_hash,n.metadata_url,n.mint_confirmation_date
 FROM public."Abum_Registration" r JOIN public."NFT_Registry" n ON n.album_registration_link=r.id AND n.registration_id=r.registration_id
 WHERE r.registration_id=$1 AND r.album_copy_number=$2`,[b.registration_id,b.copy_number]);
  if(rows.length!==1)throw Error('EXPORT_NFT_RECORD_HELD');
  const r=rows[0];
  if(r.registration_status!=='verified'||r.mint_status!=='minted'||r.polygon_network!==b.network||r.contract_address?.toLowerCase()!==b.contract_address.toLowerCase()||r.token_id!==b.token_id||!/^0x[0-9a-f]{64}$/i.test(r.transaction_hash||'')||!/^0x[0-9a-f]{40}$/i.test(r.owner_wallet||''))throw Error('EXPORT_NFT_EVIDENCE_HELD');
  // Stored Pipeline 1 evidence only, not a fresh chain or ownership verification.
  const fields={network:r.polygon_network,contractAddress:r.contract_address,tokenId:r.token_id,mintTransactionHash:r.transaction_hash,verifiedWallet:r.owner_wallet,metadataUrl:r.metadata_url,mintConfirmationDate:r.mint_confirmation_date};
  return {source:'nft.gathering-board.persisted-polygon-evidence',status:'stored_evidence_ready',freshChainVerified:false,slots:Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,{value,status:value?'ready':'not_connected'}]))};
 });
}
