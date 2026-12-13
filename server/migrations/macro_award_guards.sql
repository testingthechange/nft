BEGIN;
-- Install only after macro_award_policy.sql, while distribution is disabled.
CREATE FUNCTION ajine_private.guard_macro_policy() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'MACRO_POLICY_IMMUTABLE'; END IF;
 IF ROW(NEW.generator_source,NEW.version,NEW.win_basis_points,NEW.rarity_weights)
 IS DISTINCT FROM ROW(OLD.generator_source,OLD.version,OLD.win_basis_points,OLD.rarity_weights)
 THEN RAISE EXCEPTION 'MACRO_POLICY_IMMUTABLE'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER macro_policy_guard BEFORE UPDATE OR DELETE ON ajine_private.macro_award_policies FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_macro_policy();
CREATE TRIGGER macro_policy_truncate BEFORE TRUNCATE ON ajine_private.macro_award_policies FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.guard_macro_policy();
CREATE FUNCTION ajine_private.verify_macro_award_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE matches integer; weights jsonb;
BEGIN
 PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I' AND distribution_enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_EDITION_NOT_ACTIVE'; END IF;
 SELECT count(*) INTO matches FROM (
 SELECT 1 FROM public."Abum_Registration" WHERE registration_id=NEW.registration_id AND album_id=NEW.album_id AND album_copy_number=NEW.copy_number AND registration_status='verified' FOR SHARE
 ) verified;
 IF matches<>1 THEN RAISE EXCEPTION 'VERIFIED_REGISTRATION_REQUIRED'; END IF;
 SELECT rarity_weights INTO weights FROM ajine_private.macro_award_policies WHERE generator_source=NEW.generator_source AND version=NEW.policy_version AND enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'APPROVED_POLICY_REQUIRED'; END IF;
 IF NEW.won AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(weights) w WHERE w->>'rarity'=NEW.rarity_tier) THEN RAISE EXCEPTION 'RARITY_NOT_IN_POLICY'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION ajine_private.verify_macro_award_insert() FROM PUBLIC;
CREATE TRIGGER verify_macro_award_insert BEFORE INSERT ON ajine_private.macro_award_decisions FOR EACH ROW EXECUTE FUNCTION ajine_private.verify_macro_award_insert();
-- Existing original-loss and immutable-decision triggers remain installed.
-- No runtime grants. Trusted draw writer and policy validation remain prerequisites.
COMMIT;
