BEGIN;
CREATE FUNCTION ajine_private.require_bound_macro_root() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (
 SELECT 1 FROM ajine_private.macro_root_release_identity i
 JOIN ajine_private.macro_edition_roots e USING(edition_code,collection_id)
 JOIN ajine_private.mystery_release_supply s ON s.release_id=i.release_id AND s.edition_code=i.edition_code
 WHERE i.release_id=NEW.source_release AND s.rarity_tier<>'Ultimate'
 ) THEN RAISE EXCEPTION 'UNBOUND_MACRO_ROOT'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_bound_macro_root BEFORE INSERT ON ajine_private.macro_dilution_transfers FOR EACH ROW EXECUTE FUNCTION ajine_private.require_bound_macro_root();
REVOKE ALL ON FUNCTION ajine_private.require_bound_macro_root() FROM PUBLIC;
COMMIT;
