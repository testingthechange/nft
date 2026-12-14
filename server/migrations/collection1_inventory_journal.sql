BEGIN;

-- Phase 1 journal foundation for Collection 1 only.
-- One opening-balance row per existing release; one row per confirmed print.
-- No card inventory rows are materialized here.
CREATE TABLE IF NOT EXISTS ajine_private.collection1_inventory_journal (
  journal_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key text NOT NULL UNIQUE,
  event_type text NOT NULL CHECK (event_type IN ('OPENING_BALANCE','PRINT_CONFIRMED')),
  collection_code text NOT NULL CHECK (collection_code = 'STREET-PHARAOHS'),
  release_code text NOT NULL,
  character_code text NOT NULL,
  rarity_tier text NOT NULL,
  quantity bigint NOT NULL CHECK (quantity > 0),
  serial_prefix text NOT NULL,
  first_serial text,
  last_serial text,
  card_serial_id text UNIQUE,
  source_reference text NOT NULL,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT collection1_journal_event_shape CHECK (
    (event_type = 'OPENING_BALANCE'
      AND card_serial_id IS NULL
      AND first_serial IS NOT NULL
      AND last_serial IS NOT NULL)
    OR
    (event_type = 'PRINT_CONFIRMED'
      AND quantity = 1
      AND card_serial_id IS NOT NULL
      AND first_serial IS NULL
      AND last_serial IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS collection1_inventory_journal_release_idx
  ON ajine_private.collection1_inventory_journal(collection_code, release_code, recorded_at);

CREATE INDEX IF NOT EXISTS collection1_inventory_journal_type_idx
  ON ajine_private.collection1_inventory_journal(event_type, recorded_at);

REVOKE ALL ON ajine_private.collection1_inventory_journal FROM PUBLIC;

COMMIT;
