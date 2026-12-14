BEGIN;

-- Read-only aggregate reporting surface for Cereal.
-- Cereal reads this view only; it does not receive write access to the journal.
CREATE OR REPLACE VIEW ajine_private.cereal_collection1_inventory_report AS
 SELECT collection_code,release_code,character_code,rarity_tier,
   sum(CASE WHEN event_type='OPENING_BALANCE'
       AND account_code='INVENTORY_ASSET' AND debit_units>0
       THEN debit_units ELSE 0 END)::bigint AS opening_units,
   count(*) FILTER (WHERE event_type='PRINT_CONFIRMED'
       AND account_code='INVENTORY_ASSET' AND credit_units=1)::bigint AS printed_units,
   (sum(CASE WHEN event_type='OPENING_BALANCE'
       AND account_code='INVENTORY_ASSET' AND debit_units>0
       THEN debit_units ELSE 0 END)
    - count(*) FILTER (WHERE event_type='PRINT_CONFIRMED'
       AND account_code='INVENTORY_ASSET' AND credit_units=1))::bigint AS remaining_units,
   max(recorded_at) AS last_updated
 FROM ajine_private.collection1_inventory_journal
 GROUP BY collection_code,release_code,character_code,rarity_tier;

REVOKE ALL ON ajine_private.cereal_collection1_inventory_report FROM PUBLIC;

COMMIT;
