// Frame only: no eligibility decision, random draw or inventory mutation.
export function secondChanceGeneratorBoard(json) {
  const request = JSON.parse(json);
  if (request?.schemaVersion !== 'second-chance.request.v1') throw Error('INVALID_SECOND_CHANCE_REQUEST');
  const c = request.configuration;
  if (!c || typeof c.enabled !== 'boolean' ||
      typeof c.distributionPercentage !== 'number' ||
      !Number.isFinite(c.distributionPercentage) ||
      c.distributionPercentage < 0 || c.distributionPercentage > 100 ||
      c.inventorySource !== 'global_macro_universe' ||
      c.maximumExtraCardsPerAlbum !== 1 ||
      !Number.isSafeInteger(c.totalDistributed) || c.totalDistributed < 0)
    throw Error('INVALID_SECOND_CHANCE_CONFIGURATION');
  return JSON.stringify({
    schemaVersion: 'second-chance.return.v1',
    configuration: {
      enabled: c.enabled,
      distributionPercentage: c.distributionPercentage,
      inventorySource: c.inventorySource,
      maximumExtraCardsPerAlbum: c.maximumExtraCardsPerAlbum,
      totalDistributed: c.totalDistributed
    },
    status: 'frame_ready',
    executionEnabled: false,
    eligibilityEvaluated: false,
    assigned: false,
    inventoryChanged: false
  });
}
