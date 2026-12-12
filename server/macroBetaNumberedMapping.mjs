import {validateMacroCharacterMapping} from './macroCharacterMapping.mjs';
export function buildMacroBetaNumberedMapping(characters){
 const mapping=Array.from({length:13},(_,i)=>({
  slot:i+1,characterCode:'AJINE-'+String(i||13).padStart(2,'0'),
  name:i===11?'Bare Pharaoh':i===12?'Grateful Pharaoh':'Character '+(i||13)
 }));
 return {...validateMacroCharacterMapping(characters,mapping),phase:'Beta',identityStatus:'provisional',distributionActive:false};
}
