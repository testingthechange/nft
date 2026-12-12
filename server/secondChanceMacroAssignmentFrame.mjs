// Pure JSON frame. Only Macro may supply allocation evidence.
// This does not verify live ledger evidence or write registry records.
export function prepareSecondChanceMacroAssignment({registered,assignments}={}){
 if(registered?.registered!==true||!Array.isArray(registered.ids)||!Number.isSafeInteger(registered.count)||registered.count!==registered.ids.length||typeof registered.requestId!=='string'||!registered.requestId.trim()||!Array.isArray(assignments)||assignments.length!==registered.count)throw Error('INVALID_ASSIGNMENT_BATCH');
 const ids=new Set(registered.ids);
 if(ids.size!==registered.count||registered.ids.some(id=>typeof id!=='string'||!/^SC-[A-F0-9]{64}$/.test(id)))throw Error('INVALID_REGISTERED_IDS');
 const cards=new Set(),refs=new Set(),seen=new Set();
 const records=assignments.map(a=>{
  if(!a||a.source!=='macro'||a.requestId!==registered.requestId||!ids.has(a.secondChanceId)||seen.has(a.secondChanceId)||a.originalLoser!==true||a.allocationConfirmed!==true)throw Error('INVALID_MACRO_ASSIGNMENT');
  for(const k of ['originalCardId','rewardCardId','rewardRarity','allocationRef'])if(typeof a[k]!=='string'||!a[k].trim())throw Error('INVALID_MACRO_ASSIGNMENT');
  if(a.originalCardId===a.rewardCardId||cards.has(a.originalCardId)||cards.has(a.rewardCardId)||refs.has(a.allocationRef))throw Error('DUPLICATE_MACRO_CARD');
  cards.add(a.originalCardId);cards.add(a.rewardCardId);refs.add(a.allocationRef);seen.add(a.secondChanceId);
  return Object.freeze({second_chance_id:a.secondChanceId,macro_request_id:registered.requestId,original_mystery_card_id:a.originalCardId,reward_mystery_card_id:a.rewardCardId,reward_rarity:a.rewardRarity,macro_allocation_ref:a.allocationRef,status:'assigned'});
 });
 return Object.freeze({schemaVersion:'second-chance.macro-assignment.v1',records:Object.freeze(records),registryWritten:false,inventoryChanged:false});
}
