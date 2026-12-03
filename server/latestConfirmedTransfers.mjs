// Select only the newest chain-confirmed transfer for each registered copy.
// Older confirmed transfers must never be replayed after subsequent resale.
export const latestConfirmedTransfersSql = `SELECT newest.bid_id::text AS bid_id
FROM (
 SELECT DISTINCT ON (q.registration_id) q.bid_id,q.confirmed_at,q.created_at
 FROM ajine_private.skin_lab_polygon_transfers q
 WHERE q.status='confirmed' AND q.transaction_hash IS NOT NULL
   AND q.confirmed_at IS NOT NULL
 ORDER BY q.registration_id,q.confirmed_at DESC,q.created_at DESC,q.bid_id DESC
) newest
ORDER BY newest.confirmed_at ASC,newest.created_at ASC,newest.bid_id ASC LIMIT 100`;
