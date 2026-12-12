BEGIN;
LOCK TABLE ajine_private.mystery_release_supply IN ACCESS EXCLUSIVE MODE;
CREATE TABLE ajine_private.macro_dilution_transfers (
 request_id text PRIMARY KEY CHECK(length(request_id) BETWEEN 1 AND 200),
 edition_code text NOT NULL,
 rarity_tier text NOT NULL CHECK(rarity_tier <> 'Ultimate'),
 source_release uuid NOT NULL REFERENCES ajine_private.mystery_release_supply(release_id),
 target_release uuid NOT NULL,
 quantity bigint NOT NULL CHECK(quantity>0),
 transferred_at timestamptz NOT NULL DEFAULT now(),
 CHECK(source_release<>target_release),
 FOREIGN KEY(edition_code,rarity_tier) REFERENCES ajine_private.macro_rarity_budget(edition_code,rarity_tier)
);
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
  IF ROW(NEW.release_id,NEW.edition_code,NEW.rarity_tier) IS DISTINCT FROM ROW(OLD.release_id,OLD.edition_code,OLD.rarity_tier) THEN RAISE EXCEPTION 'MACRO_SUPPLY_IDENTITY_IMMUTABLE'; END IF;
  IF NEW.lifetime_max_supply<>OLD.lifetime_max_supply THEN
   IF pg_trigger_depth()<>2 OR NEW.lifetime_max_supply>=OLD.lifetime_max_supply OR NEW.rarity_tier='Ultimate' OR NEW.reserved_count<>OLD.reserved_count OR NEW.confirmed_count<>OLD.confirmed_count THEN RAISE EXCEPTION 'MACRO_CAPACITY_CHANGE_FORBIDDEN'; END IF;
   UPDATE ajine_private.macro_rarity_budget SET provisioned=provisioned-(OLD.lifetime_max_supply-NEW.lifetime_max_supply)
    WHERE edition_code=NEW.edition_code AND rarity_tier=NEW.rarity_tier;
  END IF;
  IF NEW.reserved_count>OLD.reserved_count THEN
   PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code=NEW.edition_code AND distribution_enabled FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_EDITION_NOT_ACTIVE'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION ajine_private.apply_macro_dilution() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s ajine_private.mystery_release_supply%ROWTYPE;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'DILUTION_HISTORY_IMMUTABLE'; END IF;
 SELECT * INTO STRICT s FROM ajine_private.mystery_release_supply WHERE release_id=NEW.source_release FOR UPDATE;
 IF s.edition_code<>NEW.edition_code OR s.rarity_tier<>NEW.rarity_tier OR NEW.rarity_tier='Ultimate' THEN RAISE EXCEPTION 'DILUTION_LAYER_MISMATCH'; END IF;
 IF NEW.quantity>s.lifetime_max_supply-s.reserved_count-s.confirmed_count OR NEW.quantity>=s.lifetime_max_supply THEN RAISE EXCEPTION 'INSUFFICIENT_TRANSFERABLE_SUPPLY'; END IF;
 UPDATE ajine_private.mystery_release_supply SET lifetime_max_supply=lifetime_max_supply-NEW.quantity WHERE release_id=NEW.source_release;
 INSERT INTO ajine_private.mystery_release_supply(release_id,edition_code,rarity_tier,lifetime_max_supply) VALUES(NEW.target_release,NEW.edition_code,NEW.rarity_tier,NEW.quantity);
 RETURN NEW;
END $$;
CREATE TRIGGER macro_dilution_apply AFTER INSERT ON ajine_private.macro_dilution_transfers FOR EACH ROW EXECUTE FUNCTION ajine_private.apply_macro_dilution();
CREATE TRIGGER macro_dilution_immutable BEFORE UPDATE OR DELETE ON ajine_private.macro_dilution_transfers FOR EACH ROW EXECUTE FUNCTION ajine_private.apply_macro_dilution();
REVOKE ALL ON ajine_private.macro_dilution_transfers FROM PUBLIC;
REVOKE ALL ON FUNCTION ajine_private.apply_macro_dilution() FROM PUBLIC;
COMMIT;
