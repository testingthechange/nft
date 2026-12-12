-- Replacement for the uninstalled macro_diluter_atomic.sql.
-- Apply in a disposable test database only until verified.
BEGIN;
LOCK TABLE ajine_private.mystery_release_supply IN ACCESS EXCLUSIVE MODE;
-- Preserve all supply triggers; do not disable them.
DROP FUNCTION IF EXISTS ajine_private.transfer_macro_capacity(text,text,text,uuid,uuid,bigint);
-- The original guard forbids changes to lifetime_max_supply. Rather than bypassing
-- it, track transferable quota in a separate allocation ledger. A future
-- reservation selector must use this ledger and enforce the source quota.
CREATE TABLE ajine_private.macro_collection_allocations (
  release_id uuid PRIMARY KEY REFERENCES ajine_private.mystery_release_supply(release_id),
  edition_code text NOT NULL,
  rarity_tier text NOT NULL,
  root_release_id uuid NOT NULL REFERENCES ajine_private.mystery_release_supply(release_id),
  allocated_quantity bigint NOT NULL CHECK (allocated_quantity>0),
  is_root boolean NOT NULL DEFAULT false,
  FOREIGN KEY (edition_code,rarity_tier) REFERENCES ajine_private.macro_rarity_budget(edition_code,rarity_tier)
);
-- The ledger is scaffolding. No transfer is exposed until the reservation
-- path and identity constraints are implemented and verified.
REVOKE ALL ON ajine_private.macro_collection_allocations FROM PUBLIC;
COMMIT;
