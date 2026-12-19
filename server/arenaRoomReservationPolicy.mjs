import {tiers} from './macroEditionOne.mjs';
export const rareMacroTiers=Object.freeze(tiers.map(x=>x.rarity).filter(x=>!['Common','Uncommon'].includes(x)));
// Policy for the room only. The global inventory and Arena Standard remain shared.
export function arenaRoomReservationPolicy({distributionType,priceCents,microSelection,macroSelection}={}){
 if(!['giveaway','purchase_offer'].includes(distributionType)||!Number.isSafeInteger(priceCents)||priceCents<0||
  !['common_sequential','recognized_sequential'].includes(microSelection)||!['common','rare_and_above',...rareMacroTiers].includes(macroSelection))throw Error('ARENA_ROOM_SELECTION_INVALID');
 if(distributionType==='giveaway'&&(priceCents!==0||microSelection!=='common_sequential'||macroSelection!=='common'))throw Error('ARENA_GIVEAWAY_COMMON_ONLY');
 if(distributionType==='purchase_offer'&&(priceCents===0||(microSelection==='common_sequential'&&macroSelection==='common')))throw Error('ARENA_COLLECTOR_RARITY_REQUIRED');
 return {microSelection,macroSelection,macroSelector:rareMacroTiers.includes(macroSelection)?{selection:'tier',rarityTier:macroSelection}:{selection:macroSelection}};
}
export function macroMatchesRoomSelection(tier,selection){
 return selection==='common'?tier==='Common':selection==='rare_and_above'?rareMacroTiers.includes(tier):rareMacroTiers.includes(selection)&&tier===selection;
}
