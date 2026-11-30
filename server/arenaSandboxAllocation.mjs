import {randomInt} from "node:crypto";
import {readDropIntake} from "./arenaDropIntake.mjs";

// Preview only: never writes production provenance or changes campaign limits.
export async function previewSandboxAllocation(campaign){
 const intake=await readDropIntake(campaign);
 if(intake.reserved!==0||intake.paid<1)throw Error("SANDBOX_LEDGER_NOT_READY");
 const n=campaign.current_pool_size;
 const serials=Array.from({length:n},(_,i)=>i+1);
 const allocations=intake.entries.map((entry,i)=>{
 const j=i+randomInt(n-i);
 [serials[i],serials[j]]=[serials[j],serials[i]];
 return {...entry,serialNumber:serials[i]};
 });
 return {campaignId:campaign.id,editionSize:n,paid:intake.paid,allocations,previewOnly:true};
}
