-- Only aggregate counts; no serials, transactions, registration IDs or private source references.
CREATE OR REPLACE VIEW ajine_private.cereal_macro_live_rarity_report WITH (security_barrier=true) AS
SELECT rarity_tier,
 COALESCE(sum(debit_units) FILTER (WHERE account_code='INVENTORY_ASSET' AND event_type='OPENING_BALANCE'),0)::bigint AS opening,
 COALESCE(sum(debit_units-credit_units) FILTER (WHERE account_code='INVENTORY_ASSET' AND event_type='DILUTION_SERIAL_CONVERSION'),0)::bigint AS conversion,
 COALESCE(sum(credit_units) FILTER (WHERE account_code='INVENTORY_ASSET' AND event_type IN ('PRINT_CONFIRMED','SECOND_CHANCE_BASE_CONFIRMED','SECOND_CHANCE_BONUS_CONFIRMED')),0)::bigint AS pulled,
 COALESCE(sum(debit_units) FILTER (WHERE account_code='PRINTED_CARDS' AND event_type IN ('PRINT_CONFIRMED','SECOND_CHANCE_BASE_CONFIRMED','SECOND_CHANCE_BONUS_CONFIRMED')),0)::bigint AS printed,
 COALESCE(sum(debit_units-credit_units) FILTER (WHERE account_code='INVENTORY_ASSET'),0)::bigint AS remaining,
 count(*) FILTER (WHERE NOT (
 (event_type='OPENING_BALANCE' AND ((account_code='INVENTORY_ASSET' AND debit_units>0 AND credit_units=0) OR (account_code='OPENING_INVENTORY_EQUITY' AND debit_units=0 AND credit_units>0))) OR
 (event_type='DILUTION_SERIAL_CONVERSION' AND account_code='INVENTORY_ASSET' AND ((debit_units=1 AND credit_units=0) OR (debit_units=0 AND credit_units=1))) OR
 (event_type IN ('PRINT_CONFIRMED','SECOND_CHANCE_BASE_CONFIRMED','SECOND_CHANCE_BONUS_CONFIRMED') AND ((account_code='INVENTORY_ASSET' AND debit_units=0 AND credit_units=1) OR (account_code='PRINTED_CARDS' AND debit_units=1 AND credit_units=0)))
 ))::bigint AS invalid_lines,
 COALESCE(sum(credit_units) FILTER (WHERE account_code='OPENING_INVENTORY_EQUITY' AND event_type='OPENING_BALANCE'),0)::bigint AS opening_equity
 FROM ajine_private.macro_official_journal
 WHERE accounting_scope='collection1_serial_inventory'
 GROUP BY rarity_tier;
REVOKE ALL ON ajine_private.cereal_macro_live_rarity_report FROM PUBLIC;
GRANT SELECT ON ajine_private.cereal_macro_live_rarity_report TO cereal_report_reader;
