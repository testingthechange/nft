// Stage 5C: read-only, reconciled ledger projection for the rarity adjuster.
// No live mint, reservation, cancellation, or Directus mutation.
import pg from 'pg';
import {calculateGlobalRarityAdjuster} from './globalRarityAdjuster.mjs';

const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const nonNegative = (value, label) => {
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint')
    throw Error('INVALID_' + label);
  if (!/^(0|[1-9][0-9]*)$/.test(String(value))) throw Error('INVALID_' + label);
  const n = BigInt(value);
  if (n > MAX) throw Error('UNSAFE_' + label);
  return Number(n);
};

export function buildLedgerAdjusterProjection(rows, tiers, {referenceUniverse=20_000_000}={}) {
  if (!Array.isArray(rows)) throw Error('INVALID_LEDGER_ROWS');
  if (!tiers || typeof tiers !== 'object' || Array.isArray(tiers) || !Object.keys(tiers).length)
    throw Error('RARITY_TARGETS_REQUIRED');
  const normalByTier = Object.create(null);
  const specialByTier = Object.create(null);
  let normalDistributed = 0;
  let specialDistributed = 0;
  const seen = new Set();

  for (const row of rows) {
    const {channel,rarity_tier: tier,distributed} = row ?? {};
    if (channel !== 'normal' && channel !== 'special') throw Error('INVALID_LEDGER_CHANNEL');
    if (typeof tier !== 'string' || !Object.hasOwn(tiers,tier))
      throw Error('UNKNOWN_LEDGER_RARITY_TIER');
    const key = JSON.stringify([channel,tier]);
    if (seen.has(key)) throw Error('DUPLICATE_LEDGER_TIER_ROW');
    seen.add(key);
    const value = nonNegative(distributed,'LEDGER_COUNT');
    const destination = channel === 'normal' ? normalByTier : specialByTier;
    destination[tier] = value;
    if (channel === 'normal') {
      if (!Number.isSafeInteger(normalDistributed + value)) throw Error('LEDGER_NORMAL_OVERFLOW');
      normalDistributed += value;
    } else {
      if (!Number.isSafeInteger(specialDistributed + value)) throw Error('LEDGER_SPECIAL_OVERFLOW');
      specialDistributed += value;
    }
  }

  const adjuster = calculateGlobalRarityAdjuster({
    referenceUniverse,tiers,normalDistributed,specialDistributed,
    normalByTier,specialByTier
  });
  return {
    schemaVersion:'mystery.ledger.adjuster.connection.v1',
    source:'ajine_private.mystery_confirmed_distribution_counts',
    readOnly:true,
    distributionActive:false,
    confirmedCounts:rows.map(row=>({
      channel:row.channel,rarityTier:row.rarity_tier,
      distributed:nonNegative(row.distributed,'LEDGER_COUNT')
    })),
    adjuster:{...adjuster,mode:'ledger_read_only'}
  };
}

/**
 * Requires explicit approved tiers (probabilities sum to 1).
 * Both reads share one REPEATABLE READ / READ ONLY transaction.
 * All settled rows must reconcile to supply counters or we fail closed.
 */
export async function readLedgerRarityAdjuster({
  tiers,referenceUniverse=20_000_000,
  connectionString=process.env.NFT_DATABASE_URL,
  client
}={}) {
  if (!tiers) throw Error('RARITY_TARGETS_REQUIRED');
  if (!client && !connectionString) throw Error('NFT_DATABASE_URL_REQUIRED');
  const db = client ?? new pg.Client({
    connectionString,connectionTimeoutMillis:7000,statement_timeout:20000
  });
  const owned = !client;
  if (owned) await db.connect();
  let begun = false;
  try {
    await db.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    begun = true;
    const identity = await db.query('SELECT current_database() AS database');
    if (identity.rows[0]?.database !== 'ajine_nft_postgres')
      throw Error('WRONG_NFT_DATABASE');
    const audit = await db.query(`
      WITH ledger_totals AS (
        SELECT release_id,
          count(*) FILTER (WHERE state='reserved') AS reserved,
          count(*) FILTER (WHERE state='confirmed') AS confirmed,
          bool_or(l.rarity_tier IS DISTINCT FROM s.rarity_tier) AS tier_mismatch
        FROM ajine_private.mystery_distribution_ledger l
        JOIN ajine_private.mystery_release_supply s USING (release_id)
        GROUP BY release_id
      )
      SELECT count(*)::text AS violations
      FROM ajine_private.mystery_release_supply s
      LEFT JOIN ledger_totals l USING (release_id)
      WHERE s.reserved_count <> coalesce(l.reserved,0)
        OR s.confirmed_count <> coalesce(l.confirmed,0)
        OR coalesce(l.tier_mismatch,false)`);
    if (nonNegative(audit.rows[0]?.violations,'AUDIT_VIOLATIONS') !== 0)
      throw Error('MYSTERY_LEDGER_RECONCILIATION_REQUIRED');

    const result = await db.query(`
      SELECT channel,rarity_tier,distributed::text
      FROM ajine_private.mystery_confirmed_distribution_counts
      ORDER BY channel,rarity_tier`);
    const projection = buildLedgerAdjusterProjection(result.rows,tiers,{referenceUniverse});
    await db.query('COMMIT');
    begun=false;
    return JSON.stringify(projection);
  } catch (error) {
    if (begun) await db.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally {
    if (owned) await db.end().catch(()=>{});
  }
}
