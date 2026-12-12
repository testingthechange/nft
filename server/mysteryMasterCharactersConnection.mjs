import { readMasterCharacters } from './masterCharactersRead.mjs';
import { connectMasterCollections } from './mysteryMasterCollectionsConnection.mjs';

export async function connectMasterCharacters(requestJson) {
  const board = JSON.parse(
    await connectMasterCollections(requestJson)
  );

  const registry = JSON.parse(
    await readMasterCharacters()
  );

  if (registry.schemaVersion !== 'mystery.characters.v1')
    throw Error('INVALID_CHARACTERS_SCHEMA');

  return JSON.stringify({
    ...board,
    masterCharacters:registry,
    distributionActive:false
  });
}
