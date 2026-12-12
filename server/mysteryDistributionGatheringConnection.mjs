import {
  mysteryDistributionBoard
} from './mysteryDistributionBoard.mjs';

export function connectMysteryDistributionBoard(board) {
  if (
    board?.version !== 'ajine-nft-gathering-board-v1' ||
    board.mode !== 'verified_projection'
  ) throw Error('VERIFIED_GATHERING_REQUIRED');

  const keys = ['registrationId', 'albumId', 'copyNumber'];

  if (keys.some(k =>
    board.groups?.registration?.[k]?.status !== 'ready' ||
    board.groups.registration[k].value !== board.identity?.[k]
  )) throw Error('REGISTRATION_MISMATCH');

  const identity = Object.fromEntries(
    keys.map(k => [k, board.identity[k]])
  );

  const request = JSON.stringify({
    schemaVersion: 'mystery.request.v1',
    identity
  });

  const response = JSON.parse(
    mysteryDistributionBoard(request)
  );

  if (
    response.schemaVersion !== 'mystery.return.v1' ||
    keys.some(k => response.identity?.[k] !== identity[k])
  ) throw Error('MYSTERY_RETURN_MISMATCH');

  return {
    ...board,
    groups: {
      ...board.groups,
      mysteryDistribution: response
    }
  };
}
