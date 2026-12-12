-- Future authoritative Arena Micro/Macro outcome contract.
-- Not installed by this migration file's mere presence. No automatic writes or draws.
-- A trusted producer must verify both original outcomes and registration mapping
-- before creating rows. The Second Chance selector must not infer losses.
BEGIN;
CREATE SCHEMA IF NOT EXISTS ajine_private;
CREATE TABLE IF NOT EXISTS ajine_private.arena_finalized_rarity_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id integer NOT NULL,
  drop_execution_id uuid NOT NULL,
  purchase_slot integer NOT NULL CHECK(purchase_slot>0),
  registration_id text NOT NULL CHECK(length(btrim(registration_id))>0),
  album_id text NOT NULL CHECK(length(btrim(album_id))>0),
  copy_number text NOT NULL CHECK(length(btrim(copy_number))>0),
  micro_won boolean NOT NULL,
  macro_won boolean NOT NULL,
  micro_evidence_ref text NOT NULL CHECK(length(btrim(micro_evidence_ref))>0),
  macro_evidence_ref text NOT NULL CHECK(length(btrim(macro_evidence_ref))>0),
  verified_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(campaign_id,drop_execution_id,purchase_slot),
  UNIQUE(campaign_id,drop_execution_id,registration_id),
  UNIQUE(campaign_id,drop_execution_id,album_id,copy_number)
);
CREATE INDEX IF NOT EXISTS arena_final_rarity_campaign_exec_idx
 ON ajine_private.arena_finalized_rarity_outcomes(campaign_id,drop_execution_id);
REVOKE ALL ON ajine_private.arena_finalized_rarity_outcomes FROM PUBLIC;
COMMIT;
