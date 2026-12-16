// Pure server-side policy; no campaign mutations or Jingle Arena dependencies.
export function albumArenaSchedule(c, now = Date.now()) {
 const closed = {presaleOpen:false, publicReleaseAllowed:false, dropDue:false};
 if (!c || c.status !== 'published' || c.schedule_hold !== false || !Number.isFinite(now)) return closed;
 const parse = v => typeof v === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(v) ? Date.parse(v) : NaN;
 const opens = parse(c.opens_at), launch = parse(c.album_release_at), drop = parse(c.release_at);
 if (![opens,launch,drop].every(Number.isFinite) || opens >= launch || drop < launch) return closed;
 return {
  presaleOpen: now >= opens && now < launch && c.edition_locked === false,
  publicReleaseAllowed: now >= launch,
  // Sold-out range locking is not execution; a sold-out room must still drop.
  dropDue: now >= drop && c.release_mode === 'scheduled' && typeof c.edition_locked === 'boolean'
 };
}
