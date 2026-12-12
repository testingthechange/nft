// Orchestrate verified Arena results -> Directus percentage -> selected registration
// list -> pending shared-Macro request. Read-only; not a live drop scheduler.
import {readFinalizedArenaSecondChanceProposal} from './arenaSecondChanceFinalizedOutcomeRead.mjs';
import {buildSecondChanceMacroRequest,validateSecondChanceMacroRequest} from './secondChanceMacroRequest.mjs';

export async function prepareSecondChanceMacroRequestForArena(campaignId, options={}) {
  const proposal=await readFinalizedArenaSecondChanceProposal(campaignId,options);
  const requestJson=buildSecondChanceMacroRequest(proposal);
  const acknowledgement=validateSecondChanceMacroRequest(requestJson);
  return Object.freeze({
    proposal,
    requestJson,
    acknowledgement,
    status:'ready_for_future_atomic_persistence',
    executed:false,
    inventoryChanged:false
  });
}
