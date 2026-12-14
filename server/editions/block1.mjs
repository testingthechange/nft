/**
 * Block 1 edition declaration.
 *
 * This is metadata only. It does not provision inventory, create card IDs,
 * control Macro, or participate in dilution, Second Chance, NFT recording,
 * or Cereal reporting.
 *
 * Collection 1 is the source collection for this edition. The canonical
 * Master Collections record key must be resolved from Directus before a
 * live relationship is installed; do not guess or create a duplicate.
 */
export const block1Edition = Object.freeze({
  editionCode: 'BLOCK-1',
  editionName: 'Block 1',
  totalUnits: 40_000_000,
  sourceCollection: Object.freeze({
    collectionNumber: 1,
    collectionName: 'Street Pharaohs',
    canonicalCollectionCode: null,
    relationshipStatus: 'pending_directus_reference'
  }),
  role: 'declaration_only',
  operationalConnections: Object.freeze([]),
  inventoryProvisioning: false,
  distributionEnabled: false
});

export function validateBlock1Edition() {
  if (block1Edition.totalUnits !== 40_000_000) {
    throw new Error('BLOCK1_TOTAL_MUST_EQUAL_40000000');
  }
  if (block1Edition.role !== 'declaration_only') {
    throw new Error('BLOCK1_MUST_REMAIN_DECLARATION_ONLY');
  }
  if (block1Edition.inventoryProvisioning ||
      block1Edition.distributionEnabled ||
      block1Edition.operationalConnections.length !== 0) {
    throw new Error('BLOCK1_MUST_NOT_CONTROL_OPERATIONS');
  }
  return block1Edition;
}
