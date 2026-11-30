// Pure campaign policy. Caller must persist atomically with authoritative slot counts.
export function advanceCampaign(c,{paid,reserved,highestCommittedSlot,requestedCeiling=c.campaign_ceiling,expand=false}){
 const ints=[c.advertised_maximum,c.campaign_ceiling,c.current_pool_size,c.initial_pool_size,c.expansion_increment,requestedCeiling,paid,reserved,highestCommittedSlot];
 if(ints.some(n=>!Number.isSafeInteger(n)||n<0)) throw new Error("Invalid campaign counts");
 if(c.edition_locked) throw new Error("Edition locked");
 if(c.initial_pool_size<1||c.expansion_increment<1||c.current_pool_size<c.initial_pool_size||c.current_pool_size>c.campaign_ceiling||c.campaign_ceiling>c.advertised_maximum||paid+reserved>c.current_pool_size||highestCommittedSlot>c.current_pool_size) throw new Error("Invalid campaign state");
 if(requestedCeiling<Math.max(c.current_pool_size,paid+reserved,highestCommittedSlot)||requestedCeiling>c.advertised_maximum) throw new Error("Ceiling outside allowed range");
 let pool=Math.min(c.current_pool_size,requestedCeiling);
 if(expand&&c.expansion_enabled&&paid===pool&&reserved===0&&pool<requestedCeiling) pool+=Math.min(c.expansion_increment,requestedCeiling-pool);
 const locked=paid===requestedCeiling&&reserved===0&&pool===requestedCeiling;
 return {...c,campaign_ceiling:requestedCeiling,current_pool_size:pool,edition_locked:locked,final_edition_size:locked?pool:null};
}
