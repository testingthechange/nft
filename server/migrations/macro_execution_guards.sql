-- Install the missing award entitlement and allow the existing protected
-- confirmation function to perform its guarded reserved -> confirmed update.
-- Does not activate the edition or grant application execution.
BEGIN;
DO $$
BEGIN
 IF to_regprocedure('ajine_private.reserve_macro_unit(text,text,text,uuid)') IS NULL
 OR to_regprocedure('ajine_private.confirm_macro_unit(uuid)') IS NULL THEN
  RAISE EXCEPTION 'MACRO_EXECUTION_FUNCTIONS_REQUIRED';
 END IF;
 IF EXISTS (
  SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
  JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='ajine_private' AND c.relname='macro_reservations'
   AND t.tgname='verify_macro_reservation_award' AND NOT t.tgisinternal
 ) THEN
  RAISE EXCEPTION 'ENTITLEMENT_TRIGGER_ALREADY_PRESENT_REVIEW_MANUALLY';
 END IF;
END $$;

CREATE FUNCTION ajine_private.verify_macro_reservation_award()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $guard$
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM ajine_private.macro_award_decisions d
  JOIN public."Abum_Registration" r
    ON r.registration_id=d.registration_id
   AND r.album_id=d.album_id
   AND r.album_copy_number=d.copy_number
   AND r.registration_status='verified'
  WHERE d.registration_id=NEW.registration_id
   AND d.generator_source=NEW.generator_source
   AND ((d.won IS TRUE AND d.rarity_tier=NEW.rarity_tier)
     OR (d.generator_source='original_mystery' AND d.won IS FALSE
         AND d.rarity_tier IS NULL AND NEW.rarity_tier='Common'))
 ) THEN
  RAISE EXCEPTION 'MACRO_AWARD_ENTITLEMENT_REQUIRED';
 END IF;
 RETURN NEW;
END;
$guard$;
REVOKE ALL ON FUNCTION ajine_private.verify_macro_reservation_award() FROM PUBLIC;
CREATE TRIGGER verify_macro_reservation_award BEFORE INSERT
 ON ajine_private.macro_reservations FOR EACH ROW
 EXECUTE FUNCTION ajine_private.verify_macro_reservation_award();

-- SECURITY DEFINER confirmation runs as its managed-Postgres installer owner.
-- Only that existing owner may update; the row transition guard still enforces
-- reserved -> confirmed and rejects changes to identity or supply metadata.
CREATE OR REPLACE FUNCTION ajine_private.block_macro_reservation_mutation()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $block$
BEGIN
 IF TG_OP='INSERT' AND current_user='macro_reservation_writer' THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND current_user IN ('macro_reservation_writer','ajine_nft_postgres_user') THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'MACRO_RESERVATION_MUTATION_FORBIDDEN';
END;
$block$;
COMMIT;
