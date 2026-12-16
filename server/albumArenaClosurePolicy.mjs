// Pure policy. Packet must originate from authenticated commercial paid ledger.
// Caller must apply patch atomically against the verified campaign version.
export function albumArenaClosurePolicy(packet,campaign){
 const hold=reason=>({accepted:false,reason});
 if(!packet||packet.type!=="album_arena.sold_out.v1"||!/^ALBUM-BETA-share_[0-9]+$/.test(packet.albumId||"")||typeof packet.manifestId!=="string"||!packet.manifestId.trim()||packet.soldOut!==true||!Number.isSafeInteger(packet.finalCeiling)||packet.finalCeiling<1||!Number.isSafeInteger(packet.finalCeiling+1)||packet.paidCount!==packet.finalCeiling)return hold("INVALID_CLOSURE");
 if(!campaign||campaign.album_id!==packet.albumId||campaign.manifest_id!==packet.manifestId||campaign.status!=="published")return hold("CAMPAIGN_MISMATCH");
 const ceiling=packet.finalCeiling;
 const first=campaign.first_copy_number,last=first+ceiling-1;
 if(campaign.campaign_ceiling!==ceiling||campaign.current_pool_size!==ceiling||!Number.isSafeInteger(first)||first<1||!Number.isSafeInteger(last)||!Number.isSafeInteger(last+1)||campaign.last_copy_number!==last)return hold("CEILING_MISMATCH");
 if(campaign.edition_locked===true){
  if(campaign.last_copy_number===last&&campaign.expansion_enabled===false)return {accepted:true,alreadyLocked:true,patch:null};
  return hold("LOCK_CONFLICT");
 }
 if(campaign.edition_locked!==false||typeof campaign.expansion_enabled!=="boolean")return hold("LOCK_UNVERIFIED");
 return {accepted:true,alreadyLocked:false,patch:{edition_locked:true,expansion_enabled:false,last_copy_number:last}};
}
