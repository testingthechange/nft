import { secondChanceGeneratorBoard } from './secondChanceGeneratorBoard.mjs';

// NFT Directus -> Second Chance Board. Read-only, fail closed, no draw or distribution.
const COLLECTION = 'AJINE_Second_Chance_Generator';
const DEFAULT_BASE = 'https://directus-on-nft.onrender.com';

function normalize(item) {
  if (!item || typeof item !== 'object') throw Error('SECOND_CHANCE_CONFIG_MISSING');
  const percentage = Number(item.distribution_percentage);
  const distributed = Number(item.total_distributed);
  const limit = Number(item.maximum_extra_cards_per_album);
  const configuration = {
    enabled: item.enabled,
    distributionPercentage: percentage,
    inventorySource: item.inventory_source,
    maximumExtraCardsPerAlbum: limit,
    totalDistributed: distributed,
  };
  // Board validates configuration shape and bounds; do not infer missing fields.
  if (item.distribution_percentage == null || item.total_distributed == null ||
      item.maximum_extra_cards_per_album == null) throw Error('SECOND_CHANCE_CONFIG_INCOMPLETE');
  return configuration;
}

export async function readSecondChanceConfiguration({
  token = process.env.AJINE_DIRECTUS_TOKEN,
  base = DEFAULT_BASE,
  fetchImpl = fetch,
} = {}) {
  if (!token) throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
  const url = new URL('/items/' + COLLECTION, base);
  url.searchParams.set('fields', 'enabled,distribution_percentage,inventory_source,maximum_extra_cards_per_album,total_distributed');
  url.searchParams.set('limit', '2');
  const response = await fetchImpl(url.toString(), {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + token },
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error('SECOND_CHANCE_CONFIG_READ_FAILED_' + response.status);
  const data = (await response.json()).data;
  // Directus singleton API can return an object; a collection returns an array.
  const items = Array.isArray(data) ? data : data ? [data] : [];
  if (items.length !== 1) throw Error('SECOND_CHANCE_CONFIG_ROW_COUNT_' + items.length);
  return normalize(items[0]);
}

export async function connectSecondChanceDirectusBoard(options = {}) {
  const configuration = await readSecondChanceConfiguration(options);
  const result = JSON.parse(secondChanceGeneratorBoard(JSON.stringify({
    schemaVersion: 'second-chance.request.v1',
    configuration,
  })));
  if (result.schemaVersion !== 'second-chance.return.v1' ||
      result.executionEnabled !== false ||
      result.inventoryChanged !== false ||
      result.assigned !== false) throw Error('SECOND_CHANCE_BOARD_RETURN_INVALID');
  return result;
}
