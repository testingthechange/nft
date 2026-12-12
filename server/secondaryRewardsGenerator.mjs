import { randomInt } from 'node:crypto';

// Isolated candidate selection only. No allocation, reveal or delivery side effects.
export function selectSecondaryReward({ enabled = false, coreOutcome, probabilityBps = 0, rewards = [] } = {}, draw = randomInt) {
  const none = reason => ({ schemaVersion: 'mystery.bonus.candidate.v1', status: reason, rewardId: null, reserved: false, finalized: false });
  if (enabled !== true) return none('disabled');
  if (coreOutcome?.finalized !== true || coreOutcome?.rarityTier !== 'Common' || coreOutcome?.standardCharacter !== true || coreOutcome?.qualifyingChase !== false) return none('ineligible');
  if (!Number.isInteger(probabilityBps) || probabilityBps < 0 || probabilityBps > 10000 || !Array.isArray(rewards)) throw Error('INVALID_BONUS_CONFIGURATION');
  const ids = new Set();
  const eligible = [];
  let total = 0;
  for (const reward of rewards) {
    if (typeof reward.id !== 'string' || !reward.id.trim() || ids.has(reward.id) || !Number.isSafeInteger(reward.weight) || reward.weight < 0 || !Number.isSafeInteger(reward.available) || reward.available < 0) throw Error('INVALID_BONUS_REWARD');
    ids.add(reward.id);
    // Only explicitly approved promotional inventory; never core collectibles.
    if (reward.enabled !== true || reward.inventoryClass !== 'promotional' || reward.coreCollectible !== false || reward.available === 0 || reward.weight === 0) continue;
    total += reward.weight;
    if (!Number.isSafeInteger(total) || total >= 2 ** 48) throw Error('INVALID_BONUS_WEIGHT_TOTAL');
    eligible.push(reward);
  }
  if (!total || !probabilityBps) return none('unavailable');
  const roll = max => {
    const n = draw(max);
    if (!Number.isSafeInteger(n) || n < 0 || n >= max) throw Error('INVALID_BONUS_DRAW');
    return n;
  };
  if (roll(10000) >= probabilityBps) return none('not_selected');
  let pick = roll(total);
  for (const reward of eligible) {
    if (pick < reward.weight) return { ...none('candidate'), rewardId: reward.id };
    pick -= reward.weight;
  }
  throw Error('INVALID_BONUS_SELECTION');
}
