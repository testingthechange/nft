-- Read-only Macro journal and ledger, based on existing authoritative records.
-- Legacy sandbox dilution and current serial inventory are separate accounting scopes.
-- Do not post a second inventory movement for an already-committed batch.
CREATE OR REPLACE VIEW ajine_private.macro_official_journal AS
WITH verified_batches AS (
 SELECT b.event_id,b.collection_code,b.quantity,b.created_at
 FROM ajine_private.macro_dilution_batches b
 JOIN ajine_private.macro_allocation_approvals a ON a.event_id=b.event_id
 AND a.source_release=b.source_release AND a.collection_code=b.collection_code
 AND a.quantity=b.quantity AND a.releases=b.releases
 WHERE b.quantity>0
 AND (SELECT sum(r.quantity) FROM ajine_private.macro_common_reductions r WHERE r.event_id=b.event_id)=b.quantity
 AND (SELECT sum(r.quantity) FROM ajine_private.macro_dilution_batch_releases r WHERE r.event_id=b.event_id)=b.quantity
 AND NOT EXISTS (SELECT 1 FROM ajine_private.macro_common_reductions r
  LEFT JOIN ajine_private.mystery_release_supply s ON s.release_id=r.release_id
  WHERE r.event_id=b.event_id AND (r.quantity<=0 OR s.rarity_tier IS DISTINCT FROM 'Common'))
 AND NOT EXISTS (
  SELECT 1 FROM jsonb_to_recordset(b.releases) x(release_id uuid,character_code text,collection_rarity text,quantity bigint)
  FULL JOIN (SELECT r.release_id,r.character_code,r.collection_rarity,r.quantity
   FROM ajine_private.macro_dilution_batch_releases r WHERE r.event_id=b.event_id) y USING(release_id)
  WHERE x.release_id IS NULL OR y.release_id IS NULL OR
  ROW(x.character_code,x.collection_rarity,x.quantity) IS DISTINCT FROM ROW(y.character_code,y.collection_rarity,y.quantity))
),
dilution_lines AS (
 SELECT 'legacy_macro_supply'::text AS accounting_scope,b.event_id AS transaction_id,
 ('dilution:'||b.event_id::text||':out:'||r.release_id::text) AS line_ref,
 'DILUTION_CONFIRMED'::text AS event_type,'DILUTION_SOURCE'::text AS account_code,
 c.collection_code::text AS collection_code,r.release_id::text AS release_ref,ch.character_code::text AS character_code,
 'Common'::text AS rarity_tier,0::bigint AS debit_units,r.quantity::bigint AS credit_units,
 b.event_id::text AS source_reference,b.created_at AS occurred_at
 FROM verified_batches b JOIN ajine_private.macro_common_reductions r USING(event_id)
 JOIN public."AJINE_Master_Releases" mr ON mr.id=r.release_id
 JOIN public."AJINE_Characters" ch ON ch.id=mr.character
 JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
 UNION ALL
 SELECT 'legacy_macro_supply',b.event_id,'dilution:'||b.event_id::text||':in:'||r.release_id::text,
 'DILUTION_CONFIRMED','DILUTION_DESTINATION',b.collection_code,r.release_id::text,r.character_code,
 r.collection_rarity,r.quantity::bigint,0::bigint,b.event_id::text,b.created_at
 FROM verified_batches b JOIN ajine_private.macro_dilution_batch_releases r USING(event_id)
 WHERE r.quantity>0
),
balanced_dilution AS (
 SELECT transaction_id FROM dilution_lines GROUP BY transaction_id
 HAVING sum(debit_units)=sum(credit_units) AND sum(debit_units)>0
)
SELECT 'collection1_serial_inventory'::text AS accounting_scope,j.transaction_id,
 j.journal_line_id::text AS line_ref,
 CASE WHEN j.event_type='PRINT_CONFIRMED' AND j.source_reference ~ '^second-chance-room:[A-Za-z0-9_-]{1,100}:base:[0-9]+$' THEN 'SECOND_CHANCE_BASE_CONFIRMED'
 WHEN j.event_type='PRINT_CONFIRMED' AND j.source_reference ~ '^second-chance-room:[A-Za-z0-9_-]{1,100}:bonus:[0-9]+$' THEN 'SECOND_CHANCE_BONUS_CONFIRMED'
 ELSE j.event_type END AS event_type,j.account_code,j.collection_code,j.release_code AS release_ref,
 j.character_code,j.rarity_tier,j.debit_units,j.credit_units,j.source_reference,j.occurred_at
 FROM ajine_private.collection1_inventory_journal j
 UNION ALL
 SELECT d.* FROM dilution_lines d JOIN balanced_dilution b USING(transaction_id);

CREATE OR REPLACE VIEW ajine_private.macro_official_ledger AS
SELECT accounting_scope,account_code,collection_code,release_ref,rarity_tier,
 sum(debit_units)::bigint AS debit_units,sum(credit_units)::bigint AS credit_units,
 sum(debit_units-credit_units)::bigint AS net_units
FROM ajine_private.macro_official_journal
GROUP BY accounting_scope,account_code,collection_code,release_ref,rarity_tier;

REVOKE ALL ON ajine_private.macro_official_journal,ajine_private.macro_official_ledger FROM PUBLIC;

