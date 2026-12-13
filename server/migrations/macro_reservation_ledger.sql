-- Foundation only: no reservation writer or runtime grants.
BEGIN;
CREATE TABLE ajine_private.macro_reservations (
 reservation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id text NOT NULL UNIQUE CHECK(length(btrim(request_id)) BETWEEN 1 AND 200),
 generator_source text NOT NULL CHECK(generator_source IN ('original_mystery','second_chance')),
 registration_id text NOT NULL CHECK(length(btrim(registration_id)) BETWEEN 1 AND 200),
 release_id uuid NOT NULL REFERENCES ajine_private.mystery_release_supply(release_id),
 rarity_tier text NOT NULL CHECK(length(btrim(rarity_tier))>0),
 status text NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','confirmed','released')),
 created_at timestamptz NOT NULL DEFAULT now(),
 confirmed_at timestamptz,
 released_at timestamptz,
 CHECK((status='reserved' AND confirmed_at IS NULL AND released_at IS NULL)
 OR (status='confirmed' AND confirmed_at IS NOT NULL AND confirmed_at>=created_at AND released_at IS NULL)
 OR (status='released' AND released_at IS NOT NULL AND released_at>=created_at AND confirmed_at IS NULL))
);
CREATE UNIQUE INDEX macro_one_live_reservation_per_source
 ON ajine_private.macro_reservations(registration_id,generator_source)
 WHERE status IN ('reserved','confirmed');
CREATE INDEX macro_reservations_release_status
 ON ajine_private.macro_reservations(release_id,status);
REVOKE ALL ON ajine_private.macro_reservations FROM PUBLIC;
-- Until the atomic writer is reviewed, block every mutation, including owner writes.
CREATE FUNCTION ajine_private.block_macro_reservation_mutation() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 RAISE EXCEPTION 'MACRO_RESERVATION_WRITER_NOT_INSTALLED';
END $$;
CREATE TRIGGER block_macro_reservation_mutation
 BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ajine_private.macro_reservations
 FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.block_macro_reservation_mutation();
REVOKE ALL ON FUNCTION ajine_private.block_macro_reservation_mutation() FROM PUBLIC;
COMMIT;
