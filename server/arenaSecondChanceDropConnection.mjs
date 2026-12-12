// Read-only adapter for verified Arena outcomes -> Directus-configured loser rule.
// NOT a live drop hook. Caller must obtain outcomes from a trusted finalized ledger.
// Does not seal IDs, write DB, issue cards, or consume Macro inventory.
import { connectSecondChanceDirectusBoard } from './secondChanceDirectusConnection.mjs';
import { proposeArenaSecondChanceAllocation } from './arenaSecondChanceLoserRule.mjs';

const nonempty = v => typeof v === 'string' && v.trim().length > 0;

export async function prepareArenaSecondChanceDrop({drop, secret, directusOptions = {}}) {
  if (!drop || drop.source !== 'nft.verified-arena-drop-results' ||
      drop.verified !== true || drop.finalized !== true ||
      !nonempty(drop.dropExecutionId) ||
      !(typeof drop.campaignId === 'string' && nonempty(drop.campaignId) ||
        Number.isSafeInteger(drop.campaignId) && drop.campaignId > 0) ||
      !Number.isSafeInteger(drop.finalizedSeatCount) || drop.finalizedSeatCount < 1 ||
      !Array.isArray(drop.seats) || drop.seats.length !== drop.finalizedSeatCount) {
    throw Error('SECOND_CHANCE_VERIFIED_DROP_REQUIRED');
  }
  // In this frame, proof of trustworthy upstream verification is the caller's job.
  // Reject incomplete input rather than manufacturing missing Micro/Macro outcomes.
  const frame = await connectSecondChanceDirectusBoard(directusOptions);
  if (frame.status !== 'frame_ready' ||
      frame.executionEnabled !== false || frame.inventoryChanged !== false ||
      frame.assigned !== false) throw Error('SECOND_CHANCE_UNSAFE_BOARD');
  const configuration = frame.configuration;
  const percentage = configuration.enabled ? configuration.distributionPercentage : 0;
  const proposal = proposeArenaSecondChanceAllocation({
    campaignId:drop.campaignId,
    dropExecutionId:drop.dropExecutionId,
    seats:drop.seats,
    distributionPercentage:percentage,
    secret,
  });
  return Object.freeze({
    schemaVersion:'arena.second-chance.directus-proposal.v1',
    configEnabled:configuration.enabled,
    configuredPercentage:configuration.distributionPercentage,
    appliedPercentage:percentage,
    ...proposal,
    assigned:false,
    issued:false,
    inventoryChanged:false,
  });
}
