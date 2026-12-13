import {readG2LiveInventory} from './g2LiveInventoryRead.mjs';
import {simulateMacroSelection} from './macroWeightedSelection.mjs';
import {tiers} from './macroEditionOne.mjs';
export function createG2SelectionBridge({read=readG2LiveInventory}={}){
 return async function select({rarityTier,source}={}){
  if(!['original_mystery','second_chance'].includes(source))throw Error('INVALID_SELECTION_SOURCE');
  if(!tiers.some(t=>t.rarity===rarityTier))throw Error('INVALID_SELECTION_RARITY');
  const snapshot=await read();
  const result=simulateMacroSelection({snapshot,rarityTier});
  return {...result,source,board:'G2',snapshotTime:snapshot.snapshotTime??null};
 };
}
export const simulateG2Selection=createG2SelectionBridge();
