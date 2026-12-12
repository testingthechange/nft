import { readMasterCollections } from './masterCollectionsRead.mjs';
import { mysteryDistributionBoard } from './mysteryDistributionBoard.mjs';

export async function connectMasterCollections(requestJson) {
  const board = JSON.parse(
    mysteryDistributionBoard(requestJson)
  );

  const registry = JSON.parse(
    await readMasterCollections()
  );

  if (registry.schemaVersion !== 'mystery.collections.v1')
    throw Error('INVALID_COLLECTIONS_SCHEMA');

  return JSON.stringify({
    ...board,
    masterCollections:registry,
    distributionActive:false
  });
}
