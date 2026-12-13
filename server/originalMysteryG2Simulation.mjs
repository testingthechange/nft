import {connectMysteryDistributionBoard} from './mysteryDistributionGatheringConnection.mjs';
import {simulateG2Selection} from './g2WeightedSelectionBridge.mjs';
// Explicit diagnostic entry point; existing synchronous production frame stays unchanged.
// rarityTier is a simulation input, not a verified award or rarity draw.
export function createOriginalMysteryG2Simulation({select=simulateG2Selection}={}){
 return async function simulate({board,rarityTier}={}){
  const verified=connectMysteryDistributionBoard(board);
  const frame=verified.groups.mysteryDistribution;
  const result=await select({source:'original_mystery',rarityTier});
  if(result?.schemaVersion!=='macro.selection.simulation.v1'||result.source!=='original_mystery'||result.board!=='G2'||result.rarityTier!==rarityTier||result.simulation!==true||result.inventoryChanged!==false||result.reservationAuthorized!==false||!['selected','distribution_disabled','tier_unavailable'].includes(result.status)||(result.status==='selected'?typeof result.selectedReleaseId!=='string'||!result.selectedReleaseId:result.selectedReleaseId!==null))throw Error('INVALID_G2_SIMULATION_RETURN');
  return {...verified,groups:{...verified.groups,mysteryDistribution:{...frame,selectionSimulation:result}}};
 };
}
export const simulateOriginalMysteryG2=createOriginalMysteryG2Simulation();
