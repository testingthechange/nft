import {planMacroReleaseSlots} from './macroReleaseSlotPlan.mjs';
// Explicit mapping only; no database writes.
export function validateMacroCharacterMapping(characters, mapping){
 const plan=planMacroReleaseSlots(characters,[]);
 if(!Array.isArray(mapping)||mapping.length!==13)throw Error('THIRTEEN_MAPPINGS_REQUIRED');
 const used=new Set();
 const slots=plan.slots.map(s=>{
  const matches=mapping.filter(m=>m.slot===s.slot);
  if(matches.length!==1)throw Error('INVALID_SLOT_MAPPING');
  const m=matches[0];
  if(typeof m.characterCode!=='string'||!m.characterCode.trim()||used.has(m.characterCode))throw Error('INVALID_OR_DUPLICATE_CHARACTER_CODE');
  used.add(m.characterCode);
  const existing=characters.find(c=>c.character_code===m.characterCode);
  if(s.rarity==='Ultimate'){
   if(existing||m.characterCode==='TBD'||!m.name?.trim())throw Error('EXCLUSIVE_ULTIMATE_IDENTITY_REQUIRED');
  }else if(!existing)throw Error('UNKNOWN_STREET_PHARAOH');
  if(s.proposedName&&m.name!==s.proposedName)throw Error('COMMON_NAME_MISMATCH');
  return {...s,characterCode:m.characterCode,characterId:existing?.id??null,name:m.name??existing?.character_name,releaseCode:plan.edition+'-SLOT-'+String(s.slot).padStart(2,'0')};
 });
 return {...plan,slots,mappingValidated:true,ultimateRegistrationRequired:true};
}
