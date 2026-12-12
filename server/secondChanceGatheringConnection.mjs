// Read-only connection: verified NFT Gathering Board <-> Second Chance frame.
// Configuration arrives from NFT Directus. No eligibility decisions or draws.
import { connectSecondChanceDirectusBoard } from './secondChanceDirectusConnection.mjs';

const IDENTITY_KEYS = ['registrationId', 'albumId', 'copyNumber'];

function verifiedIdentity(board) {
  if (board?.version !== 'ajine-nft-gathering-board-v1' ||
      board.mode !== 'verified_projection') throw Error('VERIFIED_GATHERING_REQUIRED');
  const identity = {};
  for (const key of IDENTITY_KEYS) {
    const value = board.identity?.[key];
    const slot = board.groups?.registration?.[key];
    if (typeof value !== 'string' || !value.trim() ||
        slot?.status !== 'ready' || slot.value !== value) {
      throw Error('SECOND_CHANCE_REGISTRATION_MISMATCH');
    }
    identity[key] = value;
  }
  return identity;
}

export async function connectSecondChanceGatheringBoard(gatheringBoard, options = {}) {
  const identity = verifiedIdentity(gatheringBoard);
  if (gatheringBoard.groups?.secondChance) throw Error('SECOND_CHANCE_ALREADY_CONNECTED');
  const frame = await connectSecondChanceDirectusBoard(options);
  if (frame.status !== 'frame_ready' ||
      frame.eligibilityEvaluated !== false || frame.assigned !== false ||
      frame.executionEnabled !== false || frame.inventoryChanged !== false) {
    throw Error('SECOND_CHANCE_UNSAFE_FRAME');
  }

  const jsonRequest = JSON.stringify({
    schemaVersion: 'second-chance.gathering.request.v1',
    identity,
    frameStatus: frame.status,
  });
  // Explicit JSON boundary. No customer data beyond verified registration identity.
  const projected = JSON.parse(jsonRequest);
  const jsonReturn = JSON.stringify({
    schemaVersion: 'second-chance.gathering.return.v1',
    identity: projected.identity,
    status: frame.status,
    configuration: frame.configuration,
    eligibilityEvaluated: false,
    assigned: false,
    inventoryChanged: false,
  });
  const response = JSON.parse(jsonReturn);
  if (response.schemaVersion !== 'second-chance.gathering.return.v1' ||
      IDENTITY_KEYS.some(key => response.identity[key] !== identity[key])) {
    throw Error('SECOND_CHANCE_GATHERING_RETURN_MISMATCH');
  }
  return Object.freeze({
    ...gatheringBoard,
    groups: Object.freeze({
      ...gatheringBoard.groups,
      secondChance: Object.freeze(response),
    }),
  });
}
