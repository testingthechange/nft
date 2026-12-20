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

 // Optional line items keep one room price and distribution type. Empty input
 // uses the existing single-selection form; line numbers remain stable.
export function planArenaRoomOfferLines({offerQuantity,offerLines,distributionType,priceCents,microSelection,macroSelection}={}){
 if(!Number.isSafeInteger(offerQuantity)||offerQuantity<1)throw Error('ARENA_OFFER_QUANTITY_INVALID');
 const lines=offerLines==null||(Array.isArray(offerLines)&&!offerLines.length)?[{quantity:offerQuantity,microSelection,macroSelection}]:offerLines;
 if(!Array.isArray(lines)||!lines.length||lines.length>offerQuantity)throw Error('ARENA_OFFER_LINES_INVALID');
 const result=lines.map((line,i)=>{
  if(!line||typeof line!=='object'||Array.isArray(line)||!Number.isSafeInteger(line.quantity)||line.quantity<1||Object.keys(line).some(k=>!['quantity','microSelection','macroSelection'].includes(k)))throw Error('ARENA_OFFER_LINE_INVALID');
  const policy=arenaRoomReservationPolicy({distributionType,priceCents,microSelection:line.microSelection,macroSelection:line.macroSelection});
  return {line:i+1,quantity:line.quantity,microSelection:policy.microSelection,macroSelection:policy.macroSelection};
 });
 if(result.reduce((n,x)=>n+x.quantity,0)!==offerQuantity)throw Error('ARENA_OFFER_QUANTITY_MISMATCH');
 // Allocate exact tiers ahead of the flexible rare pool, protecting scarce stock.
 return result.sort((a,b)=>Number(a.macroSelection==='rare_and_above')-Number(b.macroSelection==='rare_and_above')||a.line-b.line);
}
export function verifyArenaOfferLineReceipt(lines,pairs){
 if(!Array.isArray(pairs)||pairs.length!==lines.reduce((n,l)=>n+l.quantity,0)||new Set(pairs.map(p=>p.microCopyNumber)).size!==pairs.length||new Set(pairs.map(p=>p.macroSerial)).size!==pairs.length)return false;
 return lines.every(l=>{
  const items=pairs.filter(p=>p.offerLine===l.line);
  return items.length===l.quantity&&items.every(p=>p.microRarity===(l.microSelection==='common_sequential'?'Common':'Rare')&&macroMatchesRoomSelection(p.macroRarity,l.macroSelection));
 });
}
