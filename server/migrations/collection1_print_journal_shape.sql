BEGIN;
ALTER TABLE ajine_private.collection1_inventory_journal DROP CONSTRAINT collection1_journal_event_shape;
ALTER TABLE ajine_private.collection1_inventory_journal ADD CONSTRAINT collection1_journal_event_shape CHECK (
(event_type='OPENING_BALANCE' AND card_serial_id IS NULL AND first_serial IS NOT NULL AND last_serial IS NOT NULL AND debit_units+credit_units>0)
OR (event_type='PRINT_CONFIRMED' AND first_serial IS NULL AND last_serial IS NULL AND (
(account_code='PRINTED_CARDS' AND card_serial_id IS NULL AND debit_units=1 AND credit_units=0)
OR (account_code='INVENTORY_ASSET' AND card_serial_id IS NOT NULL AND debit_units=0 AND credit_units=1))));
COMMIT;
