import {randomInt} from 'node:crypto';
import {tiers} from './macroEditionOne.mjs';
// Pure draw primitive. Not an authoritative persisted decision or runtime entry point.
export function drawMacroAward({source,policy,originalWon},draw=randomInt){
 if(!['original_mystery','second_chance'].includes(source))throw Error('INVALID_SOURCE');
 if(source==='second_chance'&&originalWon!==false)throw Error('ORIGINAL_LOSS_REQUIRED');
 if(!policy||policy.source!==source||policy.enabled!==true||typeof policy.version!=='string'||!policy.version.trim())throw Error('APPROVED_POLICY_REQUIRED');
 const {winBasisPoints,rarityWeights}=policy;
 if(!Number.isInteger(winBasisPoints)||winBasisPoints<0||winBasisPoints>10000||!Array.isArray(rarityWeights)||!rarityWeights.length)throw Error('INVALID_POLICY');
 const seen=new Set();let total=0;
 for(const r of rarityWeights){
  if(!tiers.some(t=>t.rarity===r.rarity)||seen.has(r.rarity)||!Number.isSafeInteger(r.weight)||r.weight<=0)throw Error('INVALID_RARITY_WEIGHTS');
  seen.add(r.rarity);total+=r.weight;
 }
 if(!Number.isSafeInteger(total)||total>=2**48)throw Error('INVALID_WEIGHT_TOTAL');
 const ticket=max=>{const n=draw(max);if(!Number.isInteger(n)||n<0||n>=max)throw Error('INVALID_DRAW');return n;};
 const won=ticket(10000)<winBasisPoints;
 let rarityTier=null;
 if(won){let n=ticket(total);for(const r of rarityWeights){if(n<r.weight){rarityTier=r.rarity;break;}n-=r.weight;}}
 return Object.freeze({source,policyVersion:policy.version,won,rarityTier,finalized:false,reservationAuthorized:false});
}
