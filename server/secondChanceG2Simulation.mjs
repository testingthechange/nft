import {secondChanceGeneratorBoard} from './secondChanceGeneratorBoard.mjs';
import {simulateG2Selection} from './g2WeightedSelectionBridge.mjs';
// Diagnostic only: originalLoser and rarityTier are supplied test inputs, not entitlement.
export function createSecondChanceG2Simulation({select=simulateG2Selection}={}){
 return async function simulate({request,originalLoser,rarityTier}={}){
  const frame=JSON.parse(secondChanceGeneratorBoard(request));
  if(!frame.configuration.enabled||frame.configuration.distributionPercentage===0)return {...frame,selectionSimulation:null,simulationStatus:'second_chance_disabled'};
  if(originalLoser!==true)return {...frame,selectionSimulation:null,simulationStatus:'original_loser_required'};
  const result=await select({source:'second_chance',rarityTier});
  if(result?.schemaVersion!=='macro.selection.simulation.v1'||result.source!=='second_chance'||result.board!=='G2'||result.rarityTier!==rarityTier||result.simulation!==true||result.inventoryChanged!==false||result.reservationAuthorized!==false||!['selected','distribution_disabled','tier_unavailable'].includes(result.status)||(result.status==='selected'?typeof result.selectedReleaseId!=='string'||!result.selectedReleaseId:result.selectedReleaseId!==null))throw Error('INVALID_G2_SIMULATION_RETURN');
  return {...frame,selectionSimulation:result,simulationStatus:result.status};
 };
}
export const simulateSecondChanceG2=createSecondChanceG2Simulation();
