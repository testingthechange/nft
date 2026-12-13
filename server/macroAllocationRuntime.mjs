import {simulateMacroSelection} from './macroWeightedSelection.mjs';
// Requires a trusted transactional store with synchronized eligibility.
// No default live store or production authorization.
export function createMacroAllocationRuntime({store}={}){
 if(typeof store?.transaction!=='function')throw Error('ALLOCATION_STORE_REQUIRED');
 return async function allocate(request){
  return store.transaction(async tx=>{
   await tx.lockRequest(request.requestId);
   const existing=await tx.readReservation(request.requestId);
   if(existing)return existing;
   const snapshot=await tx.readEligibleInventory(request);
   const selected=simulateMacroSelection({snapshot,rarityTier:request.rarityTier});
   if(selected.status==='tier_unavailable')return {status:'tier_unavailable'};
   if(selected.status!=='selected')throw Error('MACRO_SELECTION_BLOCKED');
   return tx.reserve({...request,releaseId:selected.selectedReleaseId});
  });
 };
}
