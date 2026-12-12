// Approved edition budget; not a second distributable inventory.
export const editionCode='GLOBAL-MACRO-I';
export const tiers=Object.freeze([
 ['Ultimate',1,1],['Mega Grail',2,1],['Ultra Grail',40,1],
 ['Grail',400,1],['Legendary',4000,1],['Ultra Rare',40000,1],
 ['Medium Rare',100000,2],['Rare',400000,2],['Uncommon',4000000,1],
 ['Common',35455557,2]
].map(([rarity,capacity,characters])=>Object.freeze({rarity,capacity,characters})));
export const commonCharacters=Object.freeze([
 Object.freeze({name:'Bare Pharaoh',capacity:17727779,theme:'Hope'}),
 Object.freeze({name:'Grateful Pharaoh',capacity:17727778,theme:'Gratitude'})
]);
export const edition=Object.freeze({editionCode,total:40000000,characterCount:13,tiers,commonCharacters,distributionActive:false});
export function validateEdition(){
 if(tiers.reduce((s,t)=>s+t.capacity,0)!==edition.total ||
 tiers.reduce((s,t)=>s+t.characters,0)!==edition.characterCount ||
 commonCharacters.reduce((s,t)=>s+t.capacity,0)!==tiers.at(-1).capacity)
 throw Error('EDITION_BUDGET_MISMATCH');
 return edition;
}
