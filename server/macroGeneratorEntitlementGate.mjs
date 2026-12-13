import {tiers} from './macroEditionOne.mjs';

// Internal validation boundary only. No default authority, no database writes.
// The injected reader must eventually read persisted authoritative outcomes.
export function createMacroEntitlementGate({readOutcome}={}){
 if(typeof readOutcome!=='function')throw Error('AUTHORITATIVE_OUTCOME_READER_REQUIRED');
 return async function check({registrationId,source}={}){
  if(typeof registrationId!=='string'||!registrationId.trim()||!['original_mystery','second_chance'].includes(source))throw Error('INVALID_ENTITLEMENT_REQUEST');
  const outcome=await readOutcome({registrationId,source});
  if(!outcome||outcome.registrationId!==registrationId||outcome.source!==source||outcome.verifiedRegistration!==true||outcome.finalized!==true||outcome.simulation!==false)throw Error('VERIFIED_FINAL_OUTCOME_REQUIRED');
  if(source==='second_chance'&&outcome.originalWon!==false)throw Error('ORIGINAL_LOSS_REQUIRED');
  if(outcome.won===false)return Object.freeze({status:'not_awarded',registrationId,source,reservationAuthorized:false});
  if(outcome.won!==true||!tiers.some(t=>t.rarity===outcome.rarityTier)||typeof outcome.decisionId!=='string'||!outcome.decisionId.trim())throw Error('INVALID_AWARD_DECISION');
  return Object.freeze({status:'award_validated',registrationId,source,decisionId:outcome.decisionId,rarityTier:outcome.rarityTier,reservationAuthorized:false});
 };
}
