import { readMasterReleases } from './masterReleasesRead.mjs';
import { connectMasterCharacters } from './mysteryMasterCharactersConnection.mjs';

export async function connectMasterReleases(requestJson) {
  const board = JSON.parse(
    await connectMasterCharacters(requestJson)
  );

  const registry = JSON.parse(
    await readMasterReleases()
  );

  if (registry.schemaVersion !== 'mystery.releases.v1')
    throw Error('INVALID_RELEASES_SCHEMA');

  return JSON.stringify({
    ...board,
    masterReleases:registry,
    distributionActive:false
  });
}
