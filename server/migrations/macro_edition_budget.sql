BEGIN;
LOCK TABLE ajine_private.mystery_release_supply IN ACCESS EXCLUSIVE MODE;
CREATE TABLE ajine_private.macro_edition_budget (
 edition_code text PRIMARY KEY,
 lifetime_max_supply bigint NOT NULL CHECK(lifetime_max_supply>0),
 distribution_enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE ajine_private.macro_rarity_budget (
 edition_code text REFERENCES ajine_private.macro_edition_budget,
 rarity_tier text NOT NULL,
 capacity bigint NOT NULL CHECK(capacity>0),
 provisioned bigint NOT NULL DEFAULT 0 CHECK(provisioned>=0 AND provisioned<=capacity),
 PRIMARY KEY(edition_code,rarity_tier)
);
INSERT INTO ajine_private.macro_edition_budget VALUES ('GLOBAL-MACRO-I',40000000,false);
INSERT INTO ajine_private.macro_rarity_budget(edition_code,rarity_tier,capacity) VALUES
 ('GLOBAL-MACRO-I','Ultimate',1),('GLOBAL-MACRO-I','Mega Grail',2),
 ('GLOBAL-MACRO-I','Ultra Grail',40),('GLOBAL-MACRO-I','Grail',400),
 ('GLOBAL-MACRO-I','Legendary',4000),('GLOBAL-MACRO-I','Ultra Rare',40000),
 ('GLOBAL-MACRO-I','Medium Rare',100000),('GLOBAL-MACRO-I','Rare',400000),
 ('GLOBAL-MACRO-I','Uncommon',4000000),('GLOBAL-MACRO-I','Common',35455557);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM ajine_private.mystery_release_supply) THEN RAISE EXCEPTION 'EXISTING_SUPPLY_RECONCILIATION_REQUIRED'; END IF;
END $$;
ALTER TABLE ajine_private.mystery_release_supply ADD COLUMN edition_code text NOT NULL,
 ADD FOREIGN KEY(edition_code,rarity_tier) REFERENCES ajine_private.macro_rarity_budget(edition_code,rarity_tier);
CREATE FUNCTION ajine_private.guard_macro_supply() RETURNS trigger LANGUAGE plpgsql AS $$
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
  IF ROW(NEW.release_id,NEW.edition_code,NEW.rarity_tier,NEW.lifetime_max_supply) IS DISTINCT FROM ROW(OLD.release_id,OLD.edition_code,OLD.rarity_tier,OLD.lifetime_max_supply) THEN RAISE EXCEPTION 'MACRO_SUPPLY_IDENTITY_IMMUTABLE'; END IF;
  IF NEW.reserved_count>OLD.reserved_count THEN
   PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code=NEW.edition_code AND distribution_enabled FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_EDITION_NOT_ACTIVE'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_macro_supply BEFORE INSERT OR UPDATE OR DELETE ON ajine_private.mystery_release_supply FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_macro_supply();
CREATE VIEW ajine_private.macro_inventory_status AS
 SELECT b.edition_code,b.rarity_tier,b.capacity,b.provisioned,
 coalesce(sum(s.reserved_count),0) AS reserved,
 coalesce(sum(s.confirmed_count),0) AS distributed,
 b.capacity-coalesce(sum(s.reserved_count),0)-coalesce(sum(s.confirmed_count),0) AS remaining
 FROM ajine_private.macro_rarity_budget b LEFT JOIN ajine_private.mystery_release_supply s USING(edition_code,rarity_tier)
 GROUP BY b.edition_code,b.rarity_tier,b.capacity,b.provisioned;
REVOKE ALL ON ajine_private.macro_edition_budget,ajine_private.macro_rarity_budget,ajine_private.macro_inventory_status FROM PUBLIC;
COMMIT;
