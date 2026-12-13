// Internal pipeline; no public route or production activation.
// allocate must atomically reuse existing reservations and validate current eligibility.
export function createMacroDistributionRuntime({executeAward,allocate,confirm}={}){
 if([executeAward,allocate,confirm].some(fn=>typeof fn!=='function'))throw Error('MACRO_RUNTIME_DEPENDENCIES_REQUIRED');
 return async function distribute({registrationId,source}={}){
  if(typeof registrationId!=='string'||!registrationId.trim()||!['original_mystery','second_chance'].includes(source))throw Error('INVALID_DISTRIBUTION_REQUEST');
  const award=await executeAward({registrationId,source});
  if(award?.registrationId!==registrationId||award.source!==source||!award.decisionId)throw Error('AWARD_IDENTITY_MISMATCH');
  if(award.won===false)return {status:'not_awarded',decisionId:award.decisionId};
  if(award.won!==true||!award.rarityTier)throw Error('INVALID_AWARD');
  const reservation=await allocate({registrationId,source,decisionId:award.decisionId,rarityTier:award.rarityTier,requestId:'award:'+award.decisionId});
  if(reservation?.status==='tier_unavailable')return {status:'awaiting_inventory',decisionId:award.decisionId};
  if(!reservation?.reservationId||reservation.registrationId!==registrationId||reservation.source!==source||reservation.rarityTier!==award.rarityTier)throw Error('RESERVATION_IDENTITY_MISMATCH');
  const assignment=await confirm(reservation.reservationId);
  if(!assignment?.assignmentRef||assignment.reservationId!==reservation.reservationId)throw Error('ASSIGNMENT_IDENTITY_MISMATCH');
  return {status:'inventory_confirmed',decisionId:award.decisionId,reservationId:reservation.reservationId,assignmentRef:assignment.assignmentRef,customerDelivered:false};
 };
}
