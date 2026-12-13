// Pure preselection gate. Reservation must separately enforce atomic capacity.
const integer = v => /^(0|[1-9][0-9]*)$/.test(String(v)) && Number.isSafeInteger(Number(v));
const started = (v, now) => typeof v === 'string' && Number.isFinite(Date.parse(v)) && Date.parse(v) <= now;
export function isMacroDistributionEligible({edition, collection, character, release, supply, now, albumId} = {}) {
  if (!Number.isFinite(now) || !edition || !collection || !character || !release || !supply) return false;
  if (edition.edition_code !== 'GLOBAL-MACRO-I' || edition.distribution_enabled !== true || supply.edition_code !== edition.edition_code) return false;
  if (collection.id == null || character.id == null || release.id == null || character.master_collection !== collection.id || release.character !== character.id || supply.release_id !== release.id) return false;
  if (collection.collection_code === 'MACRO-TEST-COLLECTION' || collection.distribution_enabled !== true || release.distribution_enabled !== true) return false;
  if (collection.status !== 'active' || release.status !== 'active') return false;
  if (!started(collection.activation_at, now) || !started(release.activation_at, now)) return false;
  if (release.deactivation_at != null && (typeof release.deactivation_at !== 'string' || !(Date.parse(release.deactivation_at) > now))) return false;
  if (!integer(release.distribution_weight) || Number(release.distribution_weight) <= 0) return false;
  if (release.rarity_tier !== supply.rarity_tier || !release.rarity_tier) return false;
  if (![supply.lifetime_max_supply,supply.reserved_count,supply.confirmed_count].every(integer)) return false;
  if (Number(supply.lifetime_max_supply)-Number(supply.reserved_count)-Number(supply.confirmed_count) <= 0) return false;
  // Restricted or unknown scopes fail closed until the scope contract is integrated.
  if (release.album_scope !== 'global') return false;
  return true;
}
