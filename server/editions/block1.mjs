/**
 * Block 1 edition declaration.
 *
 * One connection only: Block 1 declares its total and identifies Collection 1
 * as its source. It does not create inventory or connect to operating systems.
 */
export const block1Edition = Object.freeze({
  editionCode: 'BLOCK-1',
  editionName: 'Block 1',
  totalUnits: 40_000_000,
  sourceCollection: Object.freeze({
    collectionNumber: 1,
    collectionName: 'Street Pharaohs',
    collectionCode: 'STREET-PHARAOHS'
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
  if (block1Edition.sourceCollection.collectionCode !== 'STREET-PHARAOHS') {
    throw new Error('BLOCK1_COLLECTION1_SOURCE_REQUIRED');
  }
  if (block1Edition.role !== 'declaration_only' ||
      block1Edition.inventoryProvisioning ||
      block1Edition.distributionEnabled ||
      block1Edition.operationalConnections.length !== 0) {
    throw new Error('BLOCK1_MUST_REMAIN_DECLARATION_ONLY');
  }
  return block1Edition;
}
