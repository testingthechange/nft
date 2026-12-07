// Read-only policy projection. Does not authorize checkout or allocate copies.
export function projectAlbumReleasePolicy(row) {
  if (!row || typeof row.album_id !== 'string' || !row.album_id.trim()) throw Error('RELEASE_PROFILE_REQUIRED');
  const type = row.release_type ?? 'pending';
  if (!['pending','standard','arena'].includes(type)) throw Error('INVALID_RELEASE_TYPE');
  return Object.freeze({
    album_id: row.album_id,
    release_type: type,
    selection_pending: type === 'pending',
    activation_blocked: type === 'pending',
    purchase_mode: type === 'standard' ? 'standard' : type === 'arena' ? 'arena' : 'blocked',
    requires_arena_schedule: type === 'arena',
    requires_locked_copy_allocation: type === 'arena'
  });
}
