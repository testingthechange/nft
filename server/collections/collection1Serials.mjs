/**
 * Collection 1 serial numbering.
 *
 * IDs are derived from the existing Collection 1 release code and a
 * one-based sequence within that release. This makes every card identity
 * deterministic and unique without creating 40 million database rows.
 *
 * This module does not read Edition, create inventory, print, reserve,
 * distribute, or write to Directus. Callers must supply the verified
 * Collection 1 release rows.
 */
const COLLECTION_CODE = 'STREET-PHARAOHS';
const EXPECTED_TOTAL = 40_000_000;
const CODE = /^[A-Z0-9][A-Z0-9-]{0,79}$/;

export function collection1CardSerialId({ releaseCode, sequence } = {}) {
  if (typeof releaseCode !== 'string' || !CODE.test(releaseCode)) {
    throw new Error('INVALID_COLLECTION1_RELEASE_CODE');
  }
  if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > 999_999_999) {
    throw new Error('INVALID_COLLECTION1_SERIAL_SEQUENCE');
  }
  return `${COLLECTION_CODE}-${releaseCode}-${String(sequence).padStart(9, '0')}`;
}

export function buildCollection1SerialPlan(releases, { expectedTotal = EXPECTED_TOTAL } = {}) {
  if (!Array.isArray(releases) || releases.length !== 13) {
    throw new Error('COLLECTION1_REQUIRES_13_RELEASES');
  }
  if (!Number.isSafeInteger(expectedTotal) || expectedTotal !== EXPECTED_TOTAL) {
    throw new Error('COLLECTION1_EXPECTED_TOTAL_MUST_BE_40000000');
  }
  const seen = new Set();
  let total = 0;
  const plan = releases.map(row => {
    const releaseCode = row?.release_code;
    const quantity = row?.lifetime_max_supply;
    if (typeof releaseCode !== 'string' || !CODE.test(releaseCode) || seen.has(releaseCode)) {
      throw new Error('INVALID_OR_DUPLICATE_COLLECTION1_RELEASE_CODE');
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error('INVALID_COLLECTION1_RELEASE_QUANTITY');
    }
    seen.add(releaseCode);
    total += quantity;
    if (!Number.isSafeInteger(total)) throw new Error('COLLECTION1_TOTAL_OVERFLOW');
    return Object.freeze({
      releaseCode,
      quantity,
      characterCode: row.character_code ?? null,
      characterName: row.character_name ?? null,
      rarityTier: row.rarity_tier ?? null,
      firstSerial: collection1CardSerialId({ releaseCode, sequence: 1 }),
      lastSerial: collection1CardSerialId({ releaseCode, sequence: quantity })
    });
  });
  if (total !== expectedTotal) throw new Error('COLLECTION1_RELEASE_TOTAL_MISMATCH');
  const rarityGroups = new Map();
  for (const item of plan) {
    if (!item.rarityTier) throw new Error('COLLECTION1_RARITY_REQUIRED');
    const group = rarityGroups.get(item.rarityTier) ?? [];
    group.push(item);
    rarityGroups.set(item.rarityTier, group);
  }
  const pairedShowcases = ['Rare', 'Uncommon', 'Common'].map(rarityTier => {
    const members = rarityGroups.get(rarityTier) ?? [];
    if (members.length !== 2) throw new Error('COLLECTION1_SHOWCASE_PAIR_REQUIRED:' + rarityTier);
    return Object.freeze({
      rarityTier,
      characterCount: members.length,
      combinedQuantity: members.reduce((sum, item) => sum + item.quantity, 0),
      characters: Object.freeze(members)
    });
  });
  return Object.freeze({
    collectionCode: COLLECTION_CODE,
    totalUnits: total,
    releaseCount: plan.length,
    pairedShowcases: Object.freeze(pairedShowcases),
    serialsMaterialized: false,
    inventoryChanged: false,
    releases: Object.freeze(plan)
  });
}
