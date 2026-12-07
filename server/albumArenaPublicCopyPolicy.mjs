// Pure policy. Inputs must come from verified manifest and authoritative campaign lookup.
export function publicAlbumCopyPolicy({arenaEnabled,campaign,albumId,manifestId}={}){
 const hold=reason=>({allowed:false,firstPublicCopy:null,reason});
 if(!/^ALBUM-BETA-share_[0-9]+$/.test(albumId||"")||typeof manifestId!=="string"||!manifestId.trim())return hold("IDENTITY_UNVERIFIED");
 if(arenaEnabled===false&&campaign===null)return {allowed:true,firstPublicCopy:1};
 if(arenaEnabled!==true||!campaign||campaign.album_id!==albumId||campaign.manifest_id!==manifestId)return hold("ARENA_STATE_UNVERIFIED");
 if(campaign.edition_locked!==true||campaign.expansion_enabled!==false)return hold("ARENA_RANGE_NOT_LOCKED");
 const last=campaign.last_copy_number;
 if(campaign.first_copy_number!==1||!Number.isSafeInteger(last)||last<1||!Number.isSafeInteger(last+1))return hold("ARENA_RANGE_INVALID");
 if(!Number.isSafeInteger(campaign.campaign_ceiling)||campaign.campaign_ceiling!==last)return hold("ARENA_CEILING_MISMATCH");
 return {allowed:true,firstPublicCopy:campaign.campaign_ceiling+1};
}
