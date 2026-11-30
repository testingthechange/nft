import {randomInt} from "node:crypto";

// Pure allocation: no persistence, network calls, or delivery.
// Execution owner must seal the ledger and persist the result exactly once.
export function allocateArenaDrop(campaign,intake){
 const n=campaign.final_edition_size;
 if(campaign.edition_locked!==true||!Number.isSafeInteger(n)||n<1||n!==campaign.current_pool_size||n!==campaign.campaign_ceiling||n>=2**32)throw Error("DROP_EDITION_NOT_LOCKED");
 if(intake.campaignId!==campaign.id||intake.currentPoolSize!==n||intake.paid!==n||intake.reserved!==0||!Array.isArray(intake.entries)||intake.entries.length!==n)throw Error("DROP_COUNTS_MISMATCH");
 const entries=[...intake.entries].sort((a,b)=>a.slot-b.slot);
 if(new Set(entries.map(e=>e.jingleId)).size!==n||entries.some((e,i)=>e.slot!==i+1||typeof e.jingleId!=="string"||!/^AJINE-JINGLE-[A-F0-9]{64}$/.test(e.jingleId)||typeof e.ownerId!=="string"||!e.ownerId||typeof e.orderId!=="string"||!e.orderId||typeof e.paidAt!=="string"||!Number.isFinite(Date.parse(e.paidAt))))throw Error("DROP_ENTRIES_INVALID");
 const serials=Array.from({length:n},(_,i)=>i+1);
 for(let i=n-1;i>0;i--){const j=randomInt(i+1);[serials[i],serials[j]]=[serials[j],serials[i]];}
 return {campaignId:campaign.id,editionSize:n,method:"crypto-fisher-yates-v1",allocations:entries.map((e,i)=>({...e,serialNumber:serials[i]}))};
}
