import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collection1CardSerialId,
  buildCollection1SerialPlan
} from '../server/collections/collection1Serials.mjs';

const releases = [
  {release_code:'GLOBAL-MACRO-I-SLOT-01',lifetime_max_supply:1},
  {release_code:'GLOBAL-MACRO-I-SLOT-02',lifetime_max_supply:2},
  {release_code:'GLOBAL-MACRO-I-SLOT-03',lifetime_max_supply:40},
  {release_code:'GLOBAL-MACRO-I-SLOT-04',lifetime_max_supply:400},
  {release_code:'GLOBAL-MACRO-I-SLOT-05',lifetime_max_supply:4000},
  {release_code:'GLOBAL-MACRO-I-SLOT-06',lifetime_max_supply:40000},
  {release_code:'GLOBAL-MACRO-I-SLOT-07',lifetime_max_supply:100000},
  {release_code:'GLOBAL-MACRO-I-SLOT-08',lifetime_max_supply:200000},
  {release_code:'GLOBAL-MACRO-I-SLOT-09',lifetime_max_supply:200000},
  {release_code:'GLOBAL-MACRO-I-SLOT-10',lifetime_max_supply:2000000},
  {release_code:'GLOBAL-MACRO-I-SLOT-11',lifetime_max_supply:2000000},
  {release_code:'GLOBAL-MACRO-I-SLOT-12',lifetime_max_supply:17727779},
  {release_code:'GLOBAL-MACRO-I-SLOT-13',lifetime_max_supply:17727778}
];

test('Collection 1 plan covers exactly 40 million cards across 13 existing releases', () => {
  const plan = buildCollection1SerialPlan(releases);
  assert.equal(plan.collectionCode, 'STREET-PHARAOHS');
  assert.equal(plan.totalUnits, 40_000_000);
  assert.equal(plan.releaseCount, 13);
  assert.equal(plan.serialsMaterialized, false);
  assert.equal(plan.inventoryChanged, false);
});

test('card serials are deterministic, release-scoped, and one-based', () => {
  assert.equal(
    collection1CardSerialId({releaseCode:'GLOBAL-MACRO-I-SLOT-12',sequence:1}),
    'STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-000000001'
  );
  assert.equal(
    collection1CardSerialId({releaseCode:'GLOBAL-MACRO-I-SLOT-12',sequence:17727779}),
    'STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-017727779'
  );
  assert.notEqual(
    collection1CardSerialId({releaseCode:'GLOBAL-MACRO-I-SLOT-12',sequence:1}),
    collection1CardSerialId({releaseCode:'GLOBAL-MACRO-I-SLOT-13',sequence:1})
  );
});

test('rejects duplicate release codes and incorrect totals', () => {
  assert.throws(() => buildCollection1SerialPlan([...releases.slice(0,12), {
    ...releases[11]
  }]), /DUPLICATE_COLLECTION1_RELEASE_CODE/);
  assert.throws(() => buildCollection1SerialPlan(releases, {expectedTotal:39_000_000}),
    /EXPECTED_TOTAL_MUST_BE_40000000/);
});
