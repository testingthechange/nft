import {withMarketplaceDatabase} from './marketplacePersistence.mjs';
export async function readExportNftSlots(b,prepare=null,run=withMarketplaceDatabase,recovery){
 return run(async db=>{
  await db.query('BEGIN');
  let stage='request';
  const mark=name=>{stage=name;};
  try {
  const request=(await db.query("SELECT * FROM ajine_private.export_requests WHERE id=$1 AND status='pending' FOR UPDATE",[b.request_id])).rows[0];
  if(!request||request.registration_id!==b.registration_id||request.copy_number!==b.copy_number||request.network!==b.network||request.contract_address!==b.contract_address.toLowerCase()||request.token_id!==b.token_id)throw Error('EXPORT_REQUEST_HELD');
  if(prepare && (request.agreement_id!==b.agreement_id||request.ownership_record_id!==String(b.record_id)))throw Error('EXPORT_AGREEMENT_MISMATCH');
  const {rows}=await db.query(`SELECT r.registration_id,r.album_id,r.album_copy_number,r.registration_status,r.registration_date,r.purchase_transaction_id,n.contract_address,n.token_id,n.polygon_network,n.owner_wallet,n.mint_status,n.transaction_hash,n.metadata_url,n.mint_confirmation_date
 FROM public."Abum_Registration" r JOIN public."NFT_Registry" n ON n.album_registration_link=r.id AND n.registration_id=r.registration_id
 WHERE r.registration_id=$1 AND r.album_copy_number=$2 FOR SHARE OF r,n`,[b.registration_id,b.copy_number]);
  let repair;
  if(!rows.length && prepare && request.package_status==='pending'){
    const {reconcileMint}=await import('./exportMintReconciliation.mjs');
    repair=await reconcileMint(db,b,recovery,mark);
    rows.push(repair.evidence);
  }
  mark('registry_evidence');
  if(rows.length!==1)throw Error('EXPORT_NFT_RECORD_HELD');
  const r=rows[0];
  if(r.registration_status!=='verified'||r.mint_status!=='minted'||r.polygon_network!==b.network||r.contract_address?.toLowerCase()!==b.contract_address.toLowerCase()||r.token_id!==b.token_id||!/^0x[0-9a-f]{64}$/i.test(r.transaction_hash||'')||!/^0x[0-9a-f]{40}$/i.test(r.owner_wallet||''))throw Error('EXPORT_NFT_EVIDENCE_HELD');
  // Stored Pipeline 1 evidence only, not a fresh chain or ownership verification.
  const fields={network:r.polygon_network,contractAddress:r.contract_address,tokenId:r.token_id,mintTransactionHash:r.transaction_hash,verifiedWallet:r.owner_wallet,metadataUrl:r.metadata_url,mintConfirmationDate:r.mint_confirmation_date};
  const evidence={source:'nft.gathering-board.persisted-polygon-evidence',status:'stored_evidence_ready',freshChainVerified:false,slots:Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,{value,status:value?'ready':'not_connected'}]))};
  const registrationFields={registrationId:r.registration_id,albumId:r.album_id,copyNumber:r.album_copy_number,registrationDate:r.registration_date,registrationStatus:r.registration_status,purchaseTransactionReference:r.purchase_transaction_id};
  if(Object.values(registrationFields).some(v=>v==null||v===''))throw Error('EXPORT_REGISTRATION_INCOMPLETE');
  const registrationEvidence={source:'nft.Abum_Registration',status:'stored_evidence_ready',slots:Object.fromEntries(Object.entries(registrationFields).map(([key,value])=>[key,{value,status:'ready'}]))};
  if(prepare){
    mark('package');
    const receipt=await prepare(db,b,r,request,{mark});
    mark('registry_commit');
    if(repair)await repair.persist();
    await db.query('COMMIT');
    return receipt;
  }
  const {readMysteryPreviewExport}=await import('./mysteryPreviewExport.mjs');
  const mysteryCard=await readMysteryPreviewExport(db,r);
  const manifest={mysteryCard,registrationEvidence,schemaVersion:1,complete:false,releaseEnabled:false,copyNumber:b.copy_number,nftEvidence:evidence};
  await db.query("INSERT INTO ajine_private.export_holding_room(request_id,manifest) VALUES($1,$2::jsonb) ON CONFLICT(request_id) DO UPDATE SET manifest=ajine_private.export_holding_room.manifest || EXCLUDED.manifest",[b.request_id,JSON.stringify(manifest)]);
  await db.query('COMMIT');
  return {...evidence,registrationSlotsReady:6,holdingRoomStored:true,holdingRoomStatus:'pending'};
  }catch(e){
    if(prepare){
      const reason=['TIMEOUT','SERVER_ERROR','NETWORK_ERROR','BAD_DATA','CALL_EXCEPTION','42501','23505','23514'].find(code=>code===e?.code)??'held';
      console.warn('AJINE_ESLAB_PREPARE_HELD',JSON.stringify({request_id:b.request_id,stage,reason}));
    }
    await db.query('ROLLBACK');
    throw e;
  }
 });
}
