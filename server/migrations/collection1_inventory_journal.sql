BEGIN;

-- Collection 1 Phase 1 double-entry unit journal.
-- Opening balance: debit INVENTORY_ASSET, credit OPENING_INVENTORY_EQUITY.
-- Confirmed print: debit PRINTED_CARDS, credit INVENTORY_ASSET.
-- One transaction has two balanced lines. Card serial is attached to the
-- inventory-outflow line. No individual stock rows are created.
CREATE TABLE IF NOT EXISTS ajine_private.collection1_inventory_journal (
  journal_line_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL,
  line_number smallint NOT NULL CHECK (line_number IN (1,2)),
  event_key text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('OPENING_BALANCE','PRINT_CONFIRMED')),
  account_code text NOT NULL CHECK (account_code IN (
    'INVENTORY_ASSET','OPENING_INVENTORY_EQUITY','PRINTED_CARDS'
  )),
  debit_units bigint NOT NULL DEFAULT 0 CHECK (debit_units >= 0),
  credit_units bigint NOT NULL DEFAULT 0 CHECK (credit_units >= 0),
  collection_code text NOT NULL CHECK (collection_code = 'STREET-PHARAOHS'),
  release_code text NOT NULL,
  character_code text NOT NULL,
  rarity_tier text NOT NULL,
  serial_prefix text NOT NULL,
  first_serial text,
  last_serial text,
  card_serial_id text,
  source_reference text NOT NULL,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT collection1_journal_line_unique UNIQUE(transaction_id,line_number),
  CONSTRAINT collection1_journal_event_line_unique UNIQUE(event_key,line_number),
  CONSTRAINT collection1_journal_one_sided CHECK (
    (debit_units > 0 AND credit_units = 0)
    OR (credit_units > 0 AND debit_units = 0)
  ),
  CONSTRAINT collection1_journal_event_shape CHECK (
    (event_type='OPENING_BALANCE' AND card_serial_id IS NULL
      AND first_serial IS NOT NULL AND last_serial IS NOT NULL
      AND debit_units+credit_units > 0)
    OR
    (event_type='PRINT_CONFIRMED' AND card_serial_id IS NOT NULL
      AND first_serial IS NULL AND last_serial IS NULL
      AND debit_units+credit_units = 1)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS collection1_printed_card_serial_once
  ON ajine_private.collection1_inventory_journal(card_serial_id)
  WHERE event_type='PRINT_CONFIRMED' AND card_serial_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS collection1_inventory_journal_release_idx
  ON ajine_private.collection1_inventory_journal(collection_code,release_code,recorded_at);

CREATE INDEX IF NOT EXISTS collection1_inventory_journal_type_idx
  ON ajine_private.collection1_inventory_journal(event_type,recorded_at);

CREATE OR REPLACE VIEW ajine_private.collection1_inventory_balances AS
 SELECT collection_code,release_code,character_code,rarity_tier,
   sum(debit_units-credit_units)::bigint AS on_hand_units
 FROM ajine_private.collection1_inventory_journal
 GROUP BY collection_code,release_code,character_code,rarity_tier;

-- Read-only reporting surface for Cereal. Aggregate figures only; no write path.
CREATE OR REPLACE VIEW ajine_private.cereal_collection1_inventory_report AS
 SELECT collection_code,release_code,character_code,rarity_tier,
   sum(CASE WHEN event_type='OPENING_BALANCE' AND account_code='INVENTORY_ASSET'
       THEN debit_units ELSE 0 END)::bigint AS opening_units,
   count(*) FILTER (WHERE event_type='PRINT_CONFIRMED'
       AND account_code='INVENTORY_ASSET' AND credit_units=1)::bigint AS printed_units,
   (sum(CASE WHEN event_type='OPENING_BALANCE' AND account_code='INVENTORY_ASSET'
       THEN debit_units ELSE 0 END)
    - count(*) FILTER (WHERE event_type='PRINT_CONFIRMED'
       AND account_code='INVENTORY_ASSET' AND credit_units=1))::bigint AS remaining_units,
   max(recorded_at) AS last_updated
 FROM ajine_private.collection1_inventory_journal
 GROUP BY collection_code,release_code,character_code,rarity_tier;

REVOKE ALL ON ajine_private.collection1_inventory_journal,
  ajine_private.collection1_inventory_balances,
  ajine_private.cereal_collection1_inventory_report FROM PUBLIC;

COMMIT;
