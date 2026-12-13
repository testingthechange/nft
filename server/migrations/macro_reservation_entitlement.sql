BEGIN;
CREATE FUNCTION ajine_private.verify_macro_reservation_award() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(
 SELECT 1 FROM ajine_private.macro_award_decisions d
 JOIN public."Abum_Registration" r ON r.registration_id=d.registration_id AND r.album_id=d.album_id AND r.album_copy_number=d.copy_number AND r.registration_status='verified'
 WHERE d.registration_id=NEW.registration_id AND d.generator_source=NEW.generator_source AND d.won AND d.rarity_tier=NEW.rarity_tier
 ) THEN RAISE EXCEPTION 'MACRO_WINNING_ENTITLEMENT_REQUIRED'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION ajine_private.verify_macro_reservation_award() FROM PUBLIC;
CREATE TRIGGER verify_macro_reservation_award BEFORE INSERT ON ajine_private.macro_reservations FOR EACH ROW EXECUTE FUNCTION ajine_private.verify_macro_reservation_award();
-- Existing atomic writer rolls back its supply increment if entitlement fails.
-- No execution grants; Directus eligibility synchronization remains required.
COMMIT;
