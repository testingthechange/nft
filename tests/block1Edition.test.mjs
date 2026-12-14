import test from 'node:test';
import assert from 'node:assert/strict';
import {block1Edition, validateBlock1Edition} from '../server/editions/block1.mjs';

test('Block 1 is a declaration-only 40 million unit edition sourced by Collection 1', () => {
  const edition = validateBlock1Edition();
  assert.equal(edition.editionCode, 'BLOCK-1');
  assert.equal(edition.editionName, 'Block 1');
  assert.equal(edition.totalUnits, 40_000_000);
  assert.equal(edition.sourceCollection.collectionNumber, 1);
  assert.equal(edition.sourceCollection.collectionName, 'Street Pharaohs');
  assert.equal(edition.sourceCollection.collectionCode, 'STREET-PHARAOHS');
  assert.equal(edition.role, 'declaration_only');
  assert.equal(edition.inventoryProvisioning, false);
  assert.equal(edition.distributionEnabled, false);
  assert.deepEqual(edition.operationalConnections, []);
});
