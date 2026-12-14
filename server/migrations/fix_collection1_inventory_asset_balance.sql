BEGIN;

-- Inventory on-hand is the balance of the INVENTORY_ASSET account only.
-- Do not net the offsetting OPENING_INVENTORY_EQUITY account into inventory.
CREATE OR REPLACE VIEW ajine_private.collection1_inventory_balances AS
 SELECT collection_code,release_code,character_code,rarity_tier,
   sum(debit_units-credit_units) FILTER (WHERE account_code='INVENTORY_ASSET')::bigint AS on_hand_units
 FROM ajine_private.collection1_inventory_journal
 GROUP BY collection_code,release_code,character_code,rarity_tier;

COMMIT;
