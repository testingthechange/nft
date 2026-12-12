import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateGlobalRarityAdjuster as calculate } from '../server/globalRarityAdjuster.mjs';

const tiers = { Common: 0.9, Legendary: 0.1 };
const calculateWith = overrides => calculate({
  tiers, normalDistributed: 10_000,
  normalByTier: { Common: 9000, Legendary: 1000 }, ...overrides
});

test('at par: original targets and stable 20-million reference', () => {
  const r = calculateWith({});
  assert.equal(r.referenceUniverse, 20_000_000);
  assert.equal(r.expandedUniverse, 20_000_000);
  assert.ok(Math.abs(r.tiers[0].adjustedProbability - 0.9) < 1e-10);
  assert.ok(Math.abs(r.tiers[1].adjustedProbability - 0.1) < 1e-10);
  assert.equal(r.distributionActive, false);
});

test('extra 500 Legendary units expand universe and trigger correction', () => {
  const r = calculateWith({
    specialDistributed: 500,
    specialByTier: { Legendary: 500 }
  });
  assert.equal(r.expandedUniverse, 20_000_500);
  assert.equal(r.tiers[1].actualDistributed, 1500);
  assert.equal(r.tiers[1].expectedDistributed, 1050);
  assert.equal(r.tiers[1].overageBalance, 450);
  assert.equal(r.tiers[1].adjustedProbability, 0);
  assert.equal(r.tiers[0].adjustedProbability, 1);
});

test('5 million injected units do not cause negative probabilities or unsafe integers', () => {
  const r = calculateWith({
    specialDistributed: 5_000_000,
    specialByTier: { Legendary: 5_000_000 }
  });
  assert.equal(r.expandedUniverse, 25_000_000);
  assert.equal(r.tiers[1].adjustedProbability, 0);
  assert.equal(r.tiers[1].overageBalance, 4_500_000);
});

test('recovery restores near-target distribution without modifying fixed targets', () => {
  const r = calculate({
    tiers,
    normalDistributed: 15_000,
    normalByTier: { Common: 14_000, Legendary: 1000 },
    specialDistributed: 500,
    specialByTier: { Legendary: 500 }
  });
  assert.equal(r.tiers[1].targetProbability, 0.1);
  assert.equal(r.tiers[1].overageBalance, 0);
  assert.ok(r.tiers[1].adjustedProbability > 0);
});

test('rejects inconsistent counts and invalid target percentages', () => {
  assert.throws(() => calculateWith({normalByTier:{Common:9000,Legendary:999}}), /DO_NOT_RECONCILE/);
  assert.throws(() => calculate({tiers:{Common:0.9, Legendary:0.2}}), /SUM_TO_ONE/);
  assert.throws(() => calculateWith({specialDistributed:500}), /DO_NOT_RECONCILE/);
  assert.throws(() => calculateWith({specialDistributed:-1}), /INVALID_SPECIAL_DISTRIBUTED/);
  assert.throws(() => calculateWith({normalDistributed:Number.MAX_SAFE_INTEGER,
    normalByTier:{Common:Number.MAX_SAFE_INTEGER, Legendary:0},
    specialDistributed:1,specialByTier:{Legendary:1}}), /OVERFLOW_TOTAL_DISTRIBUTED/);
});
