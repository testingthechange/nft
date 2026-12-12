const DEFAULT_REFERENCE_UNIVERSE = 20_000_000;
const MAX = Number.MAX_SAFE_INTEGER;
function quantity(value, label) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw Error('INVALID_' + label);
  return value;
}
function rate(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)
    throw Error('INVALID_RARITY_TARGET');
  return value;
}
function safeAdd(a, b, label) {
  if (a > MAX - b) throw Error('OVERFLOW_' + label);
  return a + b;
}
function safeSum(values, label) {
  return values.reduce((sum, value) => safeAdd(sum, value, label), 0);
}
/**
 * Read-only global rarity projection. Targets are fractions in [0,1], not
 * relative weights. Special allocations are counts already distributed
 * OUTSIDE normal allocations, not future release supply ceilings.
 *
 * The reference universe is the fixed 20M calibration, not a hard cap.
 * No probabilistic correction can retroactively undo an overage.
 */
export function calculateGlobalRarityAdjuster({
  referenceUniverse = DEFAULT_REFERENCE_UNIVERSE,
  tiers,
  normalDistributed = 0,
  specialDistributed = 0,
  normalByTier = {},
  specialByTier = {}
} = {}) {
  quantity(referenceUniverse, 'REFERENCE_UNIVERSE');
  if (referenceUniverse === 0) throw Error('INVALID_REFERENCE_UNIVERSE');
  quantity(normalDistributed, 'NORMAL_DISTRIBUTED');
  quantity(specialDistributed, 'SPECIAL_DISTRIBUTED');
  if (!tiers || typeof tiers !== 'object' || Array.isArray(tiers) || !Object.keys(tiers).length)
    throw Error('INVALID_RARITY_TIERS');

  const names = Object.keys(tiers);
  if (names.some(name => !name.trim() || name === '__proto__'))
    throw Error('INVALID_RARITY_TIER_NAME');
  if (!normalByTier || typeof normalByTier !== 'object' || Array.isArray(normalByTier) ||
      !specialByTier || typeof specialByTier !== 'object' || Array.isArray(specialByTier))
    throw Error('INVALID_TIER_COUNTS');
  if ([...Object.keys(normalByTier), ...Object.keys(specialByTier)]
    .some(name => !Object.hasOwn(tiers, name))) throw Error('UNKNOWN_RARITY_TIER');

  const targetTotal = names.reduce((sum, name) => sum + rate(tiers[name]), 0);
  if (Math.abs(targetTotal - 1) > 1e-12) throw Error('RARITY_TARGETS_MUST_SUM_TO_ONE');

  const normalCounts = names.map(name => quantity(normalByTier[name] ?? 0, 'NORMAL_TIER_COUNT'));
  const specialCounts = names.map(name => quantity(specialByTier[name] ?? 0, 'SPECIAL_TIER_COUNT'));
  if (safeSum(normalCounts, 'NORMAL_COUNTS') !== normalDistributed ||
      safeSum(specialCounts, 'SPECIAL_COUNTS') !== specialDistributed)
    throw Error('RARITY_COUNTS_DO_NOT_RECONCILE');

  const expandedUniverse = safeAdd(referenceUniverse, specialDistributed, 'EXPANDED_UNIVERSE');
  const totalDistributed = safeAdd(normalDistributed, specialDistributed, 'TOTAL_DISTRIBUTED');

  // Rebalance *future normal* draws toward cumulative fixed target.
  // The dynamic weights are deficit-to-target for the NEXT draw, then
  // normalized to a valid probability distribution; impossible deficits
  // are represented as debt rather than negative probability.
  const rows = names.map((name, i) => {
    const target = tiers[name];
    const actual = safeAdd(normalCounts[i], specialCounts[i], 'TIER_ACTUAL');
    const expected = totalDistributed * target;
    const balance = actual - expected;
    const desiredNext = Math.max(0, (totalDistributed + 1) * target - actual);
    return {
      tier: name,
      targetProbability: target,
      referenceAllocation: referenceUniverse * target,
      normalDistributed: normalCounts[i],
      specialDistributed: specialCounts[i],
      actualDistributed: actual,
      expectedDistributed: expected,
      overageBalance: Math.max(0, balance),
      shortfallBalance: Math.max(0, -balance),
      desiredNext
    };
  });
  const weightTotal = rows.reduce((sum, row) => sum + row.desiredNext, 0);
  const adjusted = rows.map(({desiredNext, ...row}) => ({
    ...row,
    adjustedProbability: weightTotal > 0
      ? desiredNext / weightTotal
      : row.targetProbability
  }));
  return {
    schemaVersion: 'mystery.rarity.adjuster.v1',
    mode: 'simulation_read_only',
    referenceUniverse,
    specialDistributed,
    expandedUniverse,
    normalDistributed,
    totalDistributed,
    distributionActive: false,
    tiers: adjusted
  };
}
