// Read-only candidate slots. Nothing is provisioned or activated.
import {validateEdition} from './macroEditionOne.mjs';
export function planMacroReleaseSlots(characters,releases){
 const edition=validateEdition();
 if(!Array.isArray(characters)||!Array.isArray(releases))throw Error('INVALID_MASTER_DATA');
 if(releases.length)throw Error('RELEASES_EXIST_REQUIRE_MANUAL_RECONCILIATION');
 const codes=new Set(),ids=new Set();
 for(const c of characters){
  if(!c||typeof c.character_code!=='string'||!/^AJINE-\d{2}$/.test(c.character_code)||codes.has(c.character_code)||ids.has(String(c.id)))throw Error('DUPLICATE_OR_INVALID_CHARACTER');
  codes.add(c.character_code);ids.add(String(c.id));
 }
 const expected=Array.from({length:12},(_,i)=>'AJINE-'+String(i+1).padStart(2,'0'));
 if(characters.length!==12||expected.some(c=>!codes.has(c)))throw Error('TWELVE_STREET_PHARAOHS_REQUIRED');
 let ordinal=0;
 const slots=edition.tiers.flatMap(t=>Array.from({length:t.characters},(_,i)=>{
  ordinal++;
  const capacity=t.rarity==='Common'?edition.commonCharacters[i].capacity:(t.capacity/t.characters);
  if(!Number.isInteger(capacity))throw Error('CAPACITY_NOT_DIVISIBLE '+t.rarity);
  return {slot:ordinal,rarity:t.rarity,capacity,characterCode:null,characterId:null,
   ...(t.rarity==='Common'?{proposedName:edition.commonCharacters[i].name}:{}),
   ...(t.rarity==='Ultimate'?{exclusiveIdentity:'TBD'}:{})};
 }));
 return {edition:edition.editionCode,total:edition.total,characterCount:characters.length,
  unregisteredUltimateIdentity:true,slots,plannedSupply:slots.reduce((n,s)=>n+s.capacity,0),
  provisioned:false,distributionActive:false};
}
