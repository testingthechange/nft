BEGIN;
CREATE TABLE ajine_private.macro_release_eligibility (
 release_id uuid PRIMARY KEY REFERENCES ajine_private.mystery_release_supply(release_id),
 enabled boolean NOT NULL DEFAULT false,
 weight integer NOT NULL CHECK(weight>0),
 valid_from timestamptz NOT NULL,
 valid_until timestamptz NOT NULL CHECK(valid_until>valid_from),
 CHECK(release_id<>'a2546882-cd1d-4a57-abdf-50d315a462d1'::uuid)
);
REVOKE ALL ON ajine_private.macro_release_eligibility FROM PUBLIC;
CREATE FUNCTION ajine_private.guard_macro_runtime_eligibility() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM ajine_private.macro_release_eligibility WHERE release_id=NEW.release_id AND enabled AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_RELEASE_NOT_AUTHORIZED'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION ajine_private.guard_macro_runtime_eligibility() FROM PUBLIC;
CREATE TRIGGER guard_macro_runtime_eligibility BEFORE INSERT ON ajine_private.macro_reservations FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_macro_runtime_eligibility();
-- Empty by default. No runtime grants. Directus publication and revocation
-- workflow must be connected before any eligibility rows are enabled.
COMMIT;
