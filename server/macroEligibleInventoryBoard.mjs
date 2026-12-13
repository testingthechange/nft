import {isMacroDistributionEligible} from './macroDistributionEligibility.mjs';
function index(rows,key){
 if(!Array.isArray(rows))throw Error('INVALID_INVENTORY_INPUT');
 const map=new Map();
 for(const row of rows){if(row?.[key]==null||map.has(row[key]))throw Error('DUPLICATE_OR_MISSING_ID');map.set(row[key],row);}
 return map;
}
// Internal snapshot only; not authorization to reserve or distribute.
export function gatherMacroEligibleInventory({edition,collections,characters,releases,supplies,now}={}){
 const c=index(collections,'id'),h=index(characters,'id'),r=index(releases,'id'),s=index(supplies,'release_id');
 if(!Number.isFinite(now)||edition?.edition_code!=='GLOBAL-MACRO-I')throw Error('INVALID_EDITION_SNAPSHOT');
 const candidates=[];
 for(const [id,supply] of s){
  const release=r.get(id),character=h.get(release?.character),collection=c.get(character?.master_collection);
  if(!isMacroDistributionEligible({edition,collection,character,release,supply,now}))continue;
  candidates.push({releaseId:id,rarityTier:supply.rarity_tier,weight:Number(release.distribution_weight),available:Number(supply.lifetime_max_supply)-Number(supply.reserved_count)-Number(supply.confirmed_count)});
 }
 candidates.sort((a,b)=>a.releaseId.localeCompare(b.releaseId));
 return {schemaVersion:'macro.eligible-inventory.v1',editionCode:edition.edition_code,distributionEnabled:edition.distribution_enabled===true,candidates,inventoryChanged:false,reservationAuthorized:false};
}
