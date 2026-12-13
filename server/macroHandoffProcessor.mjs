// Trust boundary between post-mint handoff queue and the Macro assignment
// orchestrator. This module has no credentials, timers or public endpoints.
// A caller must provide a separately permissioned assignment executor.
const present=v=>typeof v==='string'&&v.trim().length>0;
const allowed=new Set(['standard','arena']);
export function createMacroHandoffProcessor({store,executeOriginal,readAssembly}={}){
 if(typeof store?.withLockedHandoff!=='function'||typeof executeOriginal!=='function'||typeof readAssembly!=='function')throw Error('MACRO_HANDOFF_PORTS_REQUIRED');
 return async function process({registrationId}={}){
  if(!present(registrationId))throw Error('HANDOFF_REGISTRATION_REQUIRED');
  return store.withLockedHandoff(registrationId,async handoff=>{
   if(!handoff)return {status:'not_found',registrationId};
   if(handoff.registrationId!==registrationId||!present(handoff.albumId)||!present(handoff.copyNumber)||!allowed.has(handoff.purchaseMode))throw Error('INVALID_STORED_HANDOFF');
   if(handoff.state==='completed')return {status:'completed',registrationId,alreadyCompleted:true};
   if(handoff.state!=='pending'&&handoff.state!=='held')throw Error('HANDOFF_NOT_PROCESSABLE');
   const result=await executeOriginal({registrationId});
   if(result?.registrationId!==registrationId||result.albumId!==handoff.albumId||result.copyNumber!==handoff.copyNumber||!present(result.assignmentRef))throw Error('HANDOFF_ASSIGNMENT_MISMATCH');
   const assembly=await readAssembly({registrationId});
   if(assembly?.registrationId!==registrationId&&assembly?.status==='assembled')throw Error('HANDOFF_ASSEMBLY_IDENTITY_MISMATCH');
   if(assembly?.status==='assembled'&&assembly?.mystery?.assignmentRef!==result.assignmentRef)throw Error('HANDOFF_ASSEMBLY_ASSIGNMENT_MISMATCH');
   // NFT delivery may still be in progress. Keep durable handoff pending.
   if(assembly?.status!=='assembled')return {status:'awaiting_assembly',registrationId,assignmentRef:result.assignmentRef};
   await store.markCompleted({registrationId,assignmentRef:result.assignmentRef});
   return {status:'completed',registrationId,assignmentRef:result.assignmentRef,deliveryAuthorized:false};
  });
 };
}
