export function mysteryDistributionBoard(json) {
  const request = JSON.parse(json);
  const keys = ['registrationId', 'albumId', 'copyNumber'];

  if (
    request.schemaVersion !== 'mystery.request.v1' ||
    keys.some(k =>
      typeof request.identity?.[k] !== 'string' ||
      !request.identity[k].trim()
    )
  ) throw Error('INVALID_MYSTERY_REQUEST');

  return JSON.stringify({
    schemaVersion: 'mystery.return.v1',
    identity: Object.fromEntries(
      keys.map(k => [k, request.identity[k]])
    ),
    status: 'frame_ready',
    assigned: false,
    reserved: false,
    finalized: false,
    mysteryCard: null
  });
}
