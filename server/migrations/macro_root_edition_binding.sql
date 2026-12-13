BEGIN;
CREATE TABLE ajine_private.macro_edition_roots (
 edition_code text PRIMARY KEY REFERENCES ajine_private.macro_edition_budget(edition_code),
 collection_id uuid NOT NULL,
 collection_code text NOT NULL CHECK(length(btrim(collection_code))>0),
 UNIQUE(edition_code,collection_id)
);
CREATE TABLE ajine_private.macro_root_release_identity (
 release_id uuid PRIMARY KEY REFERENCES ajine_private.macro_root_releases(release_id),
 edition_code text NOT NULL,
 collection_id uuid NOT NULL,
 character_code text NOT NULL CHECK(length(btrim(character_code))>0),
 FOREIGN KEY(edition_code,collection_id) REFERENCES ajine_private.macro_edition_roots(edition_code,collection_id)
);
CREATE FUNCTION ajine_private.guard_macro_root_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'ROOT_IDENTITY_IMMUTABLE'; END IF;
 IF TG_TABLE_NAME='macro_root_release_identity' THEN
  IF NOT EXISTS(SELECT 1 FROM ajine_private.mystery_release_supply s WHERE s.release_id=NEW.release_id AND s.edition_code=NEW.edition_code)
   OR EXISTS(SELECT 1 FROM ajine_private.macro_dilution_transfers t WHERE t.target_release=NEW.release_id)
  THEN RAISE EXCEPTION 'INVALID_ROOT_RELEASE_IDENTITY'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_edition_root BEFORE UPDATE OR DELETE ON ajine_private.macro_edition_roots FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_macro_root_identity();
CREATE TRIGGER guard_release_root BEFORE INSERT OR UPDATE OR DELETE ON ajine_private.macro_root_release_identity FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_macro_root_identity();
INSERT INTO ajine_private.macro_edition_roots(edition_code,collection_id,collection_code)
VALUES('GLOBAL-MACRO-I','4bbbd3d5-1a0e-4f50-8b08-cae394dcb6cd','STREET-PHARAOHS');
REVOKE ALL ON ajine_private.macro_edition_roots,ajine_private.macro_root_release_identity FROM PUBLIC;
REVOKE ALL ON FUNCTION ajine_private.guard_macro_root_identity() FROM PUBLIC;
COMMIT;
