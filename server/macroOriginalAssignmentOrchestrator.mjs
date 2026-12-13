import {simulateMacroSelection} from './macroWeightedSelection.mjs';

// Controlled server-only orchestration; persistence is supplied by trusted ports.
// No HTTP route, database credentials, or distribution activation in this module.
const present=v=>typeof v==='string'&&v.trim().length>0;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createOriginalMacroAssignment({readVerifiedMicro,ensureOriginalDecision,readExistingReservation,readEligibleInventory,reserveUnit,confirmUnit,readAssembly,selectRelease=simulateMacroSelection}={}){
 for(const [name,fn] of Object.entries({readVerifiedMicro,ensureOriginalDecision,readExistingReservation,readEligibleInventory,reserveUnit,confirmUnit,readAssembly,selectRelease})){
  if(typeof fn!=='function')throw Error('MACRO_PORT_REQUIRED:'+name);
 }
 return async function assignOriginal({registrationId}={}){
  if(!present(registrationId))throw Error('REGISTRATION_REQUIRED');
  const micro=await readVerifiedMicro({registrationId});
  if(micro?.verifiedRegistration!==true||micro.registrationId!==registrationId||!present(micro.albumId)||!present(micro.copyNumber))throw Error('VERIFIED_MICRO_REQUIRED');
  // Persist the policy draw once. A loss always receives Common and retains
  // its original won=false record for independent Second Chance evaluation.
  const decision=await ensureOriginalDecision({registrationId,source:'original_mystery'});
  if(decision?.registrationId!==registrationId||decision.source!=='original_mystery'||decision.albumId!==micro.albumId||decision.copyNumber!==micro.copyNumber||!present(decision.decisionId))throw Error('MACRO_DECISION_IDENTITY_MISMATCH');
  if(decision.won!==true&&decision.won!==false)throw Error('MACRO_DECISION_REQUIRED');
  const rarityTier=decision.won===false?'Common':decision.rarityTier;
  if(!present(rarityTier)||(decision.won===false&&decision.rarityTier!=null))throw Error('MACRO_DECISION_RARITY_MISMATCH');
  const requestId='original-mystery:'+registrationId;
  let reservation=await readExistingReservation({registrationId,source:'original_mystery'});
  if(reservation){
   if(reservation.registrationId!==registrationId||reservation.source!=='original_mystery'||reservation.rarityTier!==rarityTier||!uuid.test(reservation.releaseId)||!uuid.test(reservation.reservationId)||reservation.status==='released')throw Error('EXISTING_MACRO_RESERVATION_CONFLICT');
  }else{
   const snapshot=await readEligibleInventory({albumId:micro.albumId,rarityTier,registrationId});
   const selection=selectRelease({snapshot,rarityTier});
   if(selection?.status!=='selected'||selection.simulation!==true||selection.reservationAuthorized!==false||!uuid.test(selection.selectedReleaseId))throw Error('ELIGIBLE_MACRO_RELEASE_REQUIRED');
   reservation=await reserveUnit({requestId,source:'original_mystery',registrationId,releaseId:selection.selectedReleaseId});
   if(reservation?.registrationId!==registrationId||reservation.source!=='original_mystery'||reservation.releaseId!==selection.selectedReleaseId||reservation.rarityTier!==rarityTier||!uuid.test(reservation.reservationId))throw Error('MACRO_RESERVATION_MISMATCH');
  }
  if(!['reserved','confirmed'].includes(reservation.status))throw Error('MACRO_RESERVATION_INACTIVE');
  const assignmentRef=await confirmUnit({reservationId:reservation.reservationId});
  if(!uuid.test(assignmentRef))throw Error('MACRO_CONFIRMATION_REQUIRED');
  const assembled=await readAssembly({registrationId});
  if(assembled?.status==='assembled'&&assembled.mystery?.assignmentRef!==assignmentRef)throw Error('ASSEMBLY_ASSIGNMENT_MISMATCH');
  return Object.freeze({schemaVersion:'ajine.macro-original-assignment.v1',registrationId,albumId:micro.albumId,copyNumber:micro.copyNumber,assignmentRef,assemblyStatus:assembled?.status??'pending',inventoryChangedByThisResponse:false,deliveryAuthorized:false});
 };
}
