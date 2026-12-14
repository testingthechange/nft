import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collection1CardSerialId,
  buildCollection1SerialPlan
} from '../server/collections/collection1Serials.mjs';

const releases = [
  {release_code:'GLOBAL-MACRO-I-SLOT-01',lifetime_max_supply:1,rarity_tier:'Ultimate',character_code:'AJINE-13',character_name:'Character 13'},
  {release_code:'GLOBAL-MACRO-I-SLOT-02',lifetime_max_supply:2,rarity_tier:'Mega Grail',character_code:'AJINE-01',character_name:'Character 1'},
  {release_code:'GLOBAL-MACRO-I-SLOT-03',lifetime_max_supply:40,rarity_tier:'Ultra Grail',character_code:'AJINE-02',character_name:'Character 2'},
  {release_code:'GLOBAL-MACRO-I-SLOT-04',lifetime_max_supply:400,rarity_tier:'Grail',character_code:'AJINE-03',character_name:'Character 3'},
  {release_code:'GLOBAL-MACRO-I-SLOT-05',lifetime_max_supply:4000,rarity_tier:'Legendary',character_code:'AJINE-04',character_name:'Character 4'},
  {release_code:'GLOBAL-MACRO-I-SLOT-06',lifetime_max_supply:40000,rarity_tier:'Ultra Rare',character_code:'AJINE-05',character_name:'Character 5'},
  {release_code:'GLOBAL-MACRO-I-SLOT-07',lifetime_max_supply:100000,rarity_tier:'Medium Rare',character_code:'AJINE-06',character_name:'Character 6'},
  {release_code:'GLOBAL-MACRO-I-SLOT-08',lifetime_max_supply:200000,rarity_tier:'Rare',character_code:'AJINE-07',character_name:'Character 7'},
  {release_code:'GLOBAL-MACRO-I-SLOT-09',lifetime_max_supply:200000,rarity_tier:'Rare',character_code:'AJINE-08',character_name:'Character 8'},
  {release_code:'GLOBAL-MACRO-I-SLOT-10',lifetime_max_supply:2000000,rarity_tier:'Uncommon',character_code:'AJINE-09',character_name:'Character 9'},
  {release_code:'GLOBAL-MACRO-I-SLOT-11',lifetime_max_supply:2000000,rarity_tier:'Uncommon',character_code:'AJINE-10',character_name:'Character 10'},
  {release_code:'GLOBAL-MACRO-I-SLOT-12',lifetime_max_supply:17727779,rarity_tier:'Common',character_code:'AJINE-11',character_name:'Bare Pharaoh'},
  {release_code:'GLOBAL-MACRO-I-SLOT-13',lifetime_max_supply:17727778,rarity_tier:'Common',character_code:'AJINE-12',character_name:'Grateful Pharaoh'}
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


test('Rare, Uncommon and Common each showcase two characters without changing rarity tier', () => {
  const plan = buildCollection1SerialPlan(releases);
  assert.deepEqual(plan.pairedShowcases.map(x => [x.rarityTier,x.characterCount]), [
    ['Rare',2],['Uncommon',2],['Common',2]
  ]);
  assert.deepEqual(plan.pairedShowcases.map(x => x.combinedQuantity), [
    400000,4000000,35455557
  ]);
  assert.equal(plan.pairedShowcases[2].characters[0].quantity -
    plan.pairedShowcases[2].characters[1].quantity, 1);
});
