BEGIN;

-- Cereal transaction-detail feed: one row per posted debit/credit journal line.
-- Read-only projection; preserves the balanced double-entry transaction.
CREATE OR REPLACE VIEW ajine_private.cereal_collection1_ledger_transactions AS
 SELECT
   transaction_id,
   line_number,
   event_key,
   event_type,
   account_code,
   debit_units,
   credit_units,
   collection_code,
   release_code,
   character_code,
   rarity_tier,
   serial_prefix,
   first_serial,
   last_serial,
   card_serial_id,
   source_reference,
   occurred_at,
   recorded_at
 FROM ajine_private.collection1_inventory_journal
 WHERE collection_code='STREET-PHARAOHS';

REVOKE ALL ON ajine_private.cereal_collection1_ledger_transactions FROM PUBLIC;

COMMIT;
