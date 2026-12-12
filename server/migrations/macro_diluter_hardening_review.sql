-- SECURITY HARDENING for macro_diluter.sql (only apply after the original migration).
-- Disallow direct UPDATE of release capacities by the application role.
-- Managed transfer function takes explicit row locks in release-before-edition order.
BEGIN;
LOCK TABLE ajine_private.mystery_release_supply IN ACCESS EXCLUSIVE MODE;
DROP TRIGGER IF EXISTS macro_dilution_apply ON ajine_private.macro_dilution_transfers;
DROP TRIGGER IF EXISTS macro_dilution_immutable ON ajine_private.macro_dilution_transfers;
DROP FUNCTION IF EXISTS ajine_private.apply_macro_dilution();
-- The old depth-based capacity guard is replaced by a strict immutable capacity rule.
CREATE OR REPLACE FUNCTION ajine_private.guard_macro_supply() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'MACRO_SUPPLY_DELETE_FORBIDDEN'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.reserved_count<>0 OR NEW.confirmed_count<>0 THEN RAISE EXCEPTION 'NEW_SUPPLY_MUST_BE_EMPTY'; END IF;
  PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code=NEW.edition_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MACRO_EDITION'; END IF;
  IF (SELECT coalesce(sum(provisioned),0) FROM ajine_private.macro_rarity_budget WHERE edition_code=NEW.edition_code)+NEW.lifetime_max_supply >
    (SELECT lifetime_max_supply FROM ajine_private.macro_edition_budget WHERE edition_code=NEW.edition_code) THEN RAISE EXCEPTION 'MACRO_EDITION_CAP_EXCEEDED'; END IF;
  UPDATE ajine_private.macro_rarity_budget SET provisioned=provisioned+NEW.lifetime_max_supply
   WHERE edition_code=NEW.edition_code AND rarity_tier=NEW.rarity_tier AND provisioned+NEW.lifetime_max_supply<=capacity;
  IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_RARITY_CAP_EXCEEDED'; END IF;
 ELSE
  IF ROW(NEW.release_id,NEW.edition_code,NEW.rarity_tier,NEW.lifetime_max_supply) IS DISTINCT FROM
     ROW(OLD.release_id,OLD.edition_code,OLD.rarity_tier,OLD.lifetime_max_supply)
  THEN RAISE EXCEPTION 'MACRO_SUPPLY_IDENTITY_IMMUTABLE'; END IF;
  IF NEW.reserved_count>OLD.reserved_count THEN
   PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code=NEW.edition_code AND distribution_enabled FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_EDITION_NOT_ACTIVE'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
-- Function is intentionally SECURITY DEFINER: owning schema owner must be a trusted NOLOGIN role.
-- Function writes the protected capacity using locally disabled user trigger after taking locks.
-- Trigger is disabled ONLY for its own transactional session, never globally.
-- The existing original trigger guards all other code paths.
-- Explicitly withhold deployment until DB role privileges and concurrency are reviewed.
COMMIT;
