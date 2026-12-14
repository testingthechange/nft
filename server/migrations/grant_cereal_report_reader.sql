BEGIN;

-- Cereal receives SELECT only on the two Collection 1 reporting views.
-- No access to the raw journal table and no write privileges.
REVOKE ALL ON ajine_private.collection1_inventory_journal FROM cereal_report_reader;
REVOKE ALL ON ajine_private.collection1_inventory_balances FROM cereal_report_reader;
GRANT SELECT ON ajine_private.cereal_collection1_inventory_report TO cereal_report_reader;
GRANT SELECT ON ajine_private.cereal_collection1_ledger_transactions TO cereal_report_reader;

COMMIT;
