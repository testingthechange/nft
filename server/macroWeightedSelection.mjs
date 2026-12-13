import {randomInt} from 'node:crypto';
import {tiers} from './macroEditionOne.mjs';
const validTiers=new Set(tiers.map(t=>t.rarity));
export function simulateMacroSelection({snapshot,rarityTier,draw=randomInt}={}){
 if(snapshot?.schemaVersion!=='macro.eligible-inventory.v1'||snapshot.editionCode!=='GLOBAL-MACRO-I'||snapshot.reservationAuthorized!==false||snapshot.inventoryChanged!==false||!Array.isArray(snapshot.candidates)||!validTiers.has(rarityTier))throw Error('INVALID_SELECTION_INPUT');
 const result={schemaVersion:'macro.selection.simulation.v1',rarityTier,selectedReleaseId:null,inventoryChanged:false,reservationAuthorized:false,simulation:true};
 if(snapshot.distributionEnabled!==true)return {...result,status:'distribution_disabled'};
 const ids=new Set();
 for(const c of snapshot.candidates){
  if(typeof c?.releaseId!=='string'||!c.releaseId.trim()||ids.has(c.releaseId)||!validTiers.has(c.rarityTier)||!Number.isSafeInteger(c.weight)||c.weight<=0||!Number.isSafeInteger(c.available)||c.available<=0)throw Error('INVALID_CANDIDATE');
  ids.add(c.releaseId);
 }
 const candidates=snapshot.candidates.filter(c=>c.rarityTier===rarityTier).sort((a,b)=>a.releaseId.localeCompare(b.releaseId));
 if(!candidates.length)return {...result,status:'tier_unavailable'};
 const total=candidates.reduce((n,c)=>n+c.weight,0);
 if(!Number.isSafeInteger(total)||total>=2**48)throw Error('WEIGHT_LIMIT_EXCEEDED');
 let ticket=draw(total);
 if(!Number.isSafeInteger(ticket)||ticket<0||ticket>=total)throw Error('INVALID_RANDOM_DRAW');
 for(const c of candidates){
  if(ticket<c.weight)return {...result,status:'selected',selectedReleaseId:c.releaseId};
  ticket-=c.weight;
 }
 throw Error('SELECTION_INVARIANT');
}
