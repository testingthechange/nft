-- Standalone replacement for the four uninstalled Diluter prototypes.
-- Apply after macro_edition_budget.sql, not after any prototype.
BEGIN;
LOCK TABLE ajine_private.mystery_release_supply IN ACCESS EXCLUSIVE MODE;
CREATE TABLE ajine_private.macro_root_releases (
 release_id uuid PRIMARY KEY REFERENCES ajine_private.mystery_release_supply(release_id)
);
CREATE TABLE ajine_private.macro_dilution_transfers (
 request_id text PRIMARY KEY CHECK(length(btrim(request_id)) BETWEEN 1 AND 200),
 source_release uuid NOT NULL REFERENCES ajine_private.macro_root_releases(release_id),
 target_release uuid NOT NULL UNIQUE,
 quantity bigint NOT NULL CHECK(quantity>0),
 transferred_at timestamptz NOT NULL DEFAULT now(),
 CHECK(source_release<>target_release)
);
-- Capacity changes require a matching immutable audit record and exact cumulative conservation.
ALTER TABLE ajine_private.mystery_release_supply ADD COLUMN original_capacity bigint;
UPDATE ajine_private.mystery_release_supply SET original_capacity=lifetime_max_supply;
ALTER TABLE ajine_private.mystery_release_supply ALTER COLUMN original_capacity SET NOT NULL;
CREATE OR REPLACE FUNCTION ajine_private.guard_macro_supply() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected bigint;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'MACRO_SUPPLY_DELETE_FORBIDDEN'; END IF;
 IF TG_OP='INSERT' THEN
  NEW.original_capacity:=NEW.lifetime_max_supply;
  IF NEW.reserved_count<>0 OR NEW.confirmed_count<>0 THEN RAISE EXCEPTION 'NEW_SUPPLY_MUST_BE_EMPTY'; END IF;
 ELSE
  IF ROW(NEW.release_id,NEW.edition_code,NEW.rarity_tier,NEW.original_capacity) IS DISTINCT FROM ROW(OLD.release_id,OLD.edition_code,OLD.rarity_tier,OLD.original_capacity) THEN RAISE EXCEPTION 'MACRO_SUPPLY_IDENTITY_IMMUTABLE'; END IF;
  IF NEW.lifetime_max_supply<>OLD.lifetime_max_supply THEN
   SELECT OLD.original_capacity-coalesce(sum(quantity),0) INTO expected FROM ajine_private.macro_dilution_transfers WHERE source_release=OLD.release_id;
   IF NEW.lifetime_max_supply<>expected OR NEW.lifetime_max_supply>=OLD.lifetime_max_supply OR OLD.rarity_tier='Ultimate' OR ROW(NEW.reserved_count,NEW.confirmed_count) IS DISTINCT FROM ROW(OLD.reserved_count,OLD.confirmed_count) THEN RAISE EXCEPTION 'MACRO_CAPACITY_CHANGE_FORBIDDEN'; END IF;
   UPDATE ajine_private.macro_rarity_budget SET provisioned=provisioned+NEW.lifetime_max_supply-OLD.lifetime_max_supply WHERE edition_code=OLD.edition_code AND rarity_tier=OLD.rarity_tier;
  END IF;
  IF NEW.reserved_count>OLD.reserved_count THEN
   PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code=NEW.edition_code AND distribution_enabled FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_EDITION_NOT_ACTIVE'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
-- AFTER INSERT avoids charging budget for ON CONFLICT DO NOTHING.
CREATE FUNCTION ajine_private.account_macro_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code=NEW.edition_code FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MACRO_EDITION'; END IF;
 IF (SELECT coalesce(sum(provisioned),0) FROM ajine_private.macro_rarity_budget WHERE edition_code=NEW.edition_code)+NEW.lifetime_max_supply > (SELECT lifetime_max_supply FROM ajine_private.macro_edition_budget WHERE edition_code=NEW.edition_code) THEN RAISE EXCEPTION 'MACRO_EDITION_CAP_EXCEEDED'; END IF;
 UPDATE ajine_private.macro_rarity_budget SET provisioned=provisioned+NEW.lifetime_max_supply WHERE edition_code=NEW.edition_code AND rarity_tier=NEW.rarity_tier AND provisioned+NEW.lifetime_max_supply<=capacity;
 IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_RARITY_CAP_EXCEEDED'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER account_macro_insert AFTER INSERT ON ajine_private.mystery_release_supply FOR EACH ROW EXECUTE FUNCTION ajine_private.account_macro_insert();
CREATE FUNCTION ajine_private.apply_dilution_v2() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s ajine_private.mystery_release_supply%ROWTYPE;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'DILUTION_HISTORY_IMMUTABLE'; END IF;
 SELECT * INTO STRICT s FROM ajine_private.mystery_release_supply WHERE release_id=NEW.source_release FOR UPDATE;
 IF s.rarity_tier='Ultimate' OR NEW.quantity>s.lifetime_max_supply-s.reserved_count-s.confirmed_count OR NEW.quantity>=s.lifetime_max_supply THEN RAISE EXCEPTION 'INSUFFICIENT_TRANSFERABLE_SUPPLY'; END IF;
 PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code=s.edition_code FOR UPDATE;
 UPDATE ajine_private.mystery_release_supply SET lifetime_max_supply=lifetime_max_supply-NEW.quantity WHERE release_id=s.release_id;
 INSERT INTO ajine_private.mystery_release_supply(release_id,edition_code,rarity_tier,lifetime_max_supply) VALUES(NEW.target_release,s.edition_code,s.rarity_tier,NEW.quantity);
 RETURN NEW;
END $$;
CREATE TRIGGER apply_dilution_v2 AFTER INSERT ON ajine_private.macro_dilution_transfers FOR EACH ROW EXECUTE FUNCTION ajine_private.apply_dilution_v2();
CREATE TRIGGER immutable_dilution_v2 BEFORE UPDATE OR DELETE ON ajine_private.macro_dilution_transfers FOR EACH ROW EXECUTE FUNCTION ajine_private.apply_dilution_v2();
REVOKE ALL ON ajine_private.macro_root_releases,ajine_private.macro_dilution_transfers FROM PUBLIC;
REVOKE ALL ON FUNCTION ajine_private.apply_dilution_v2(),ajine_private.account_macro_insert() FROM PUBLIC;
COMMIT;
