BEGIN;
ALTER TABLE ajine_private.macro_reservations ADD COLUMN assignment_ref uuid UNIQUE;
ALTER TABLE ajine_private.macro_reservations ADD CHECK ((status='confirmed')=(assignment_ref IS NOT NULL));
CREATE OR REPLACE FUNCTION ajine_private.block_macro_reservation_mutation() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP IN ('INSERT','UPDATE') AND current_user='macro_reservation_writer' THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'MACRO_RESERVATION_MUTATION_FORBIDDEN';
END;
$$;
CREATE FUNCTION ajine_private.guard_macro_reservation_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.status<>'reserved' OR NEW.status<>'confirmed' OR ROW(OLD.reservation_id,OLD.request_id,OLD.generator_source,OLD.registration_id,OLD.release_id,OLD.rarity_tier,OLD.created_at,OLD.released_at) IS DISTINCT FROM ROW(NEW.reservation_id,NEW.request_id,NEW.generator_source,NEW.registration_id,NEW.release_id,NEW.rarity_tier,NEW.created_at,NEW.released_at) THEN RAISE EXCEPTION 'INVALID_RESERVATION_TRANSITION'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_macro_reservation_transition BEFORE UPDATE ON ajine_private.macro_reservations FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_macro_reservation_transition();
GRANT UPDATE(status,confirmed_at,assignment_ref) ON ajine_private.macro_reservations TO macro_reservation_writer;
GRANT UPDATE(confirmed_count) ON ajine_private.mystery_release_supply TO macro_reservation_writer;
CREATE FUNCTION ajine_private.confirm_macro_unit(p_reservation uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r ajine_private.macro_reservations%ROWTYPE; a uuid;
BEGIN
 SELECT * INTO r FROM ajine_private.macro_reservations WHERE reservation_id=p_reservation FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_NOT_FOUND'; END IF;
 IF r.status='confirmed' THEN RETURN r.assignment_ref; END IF;
 IF r.status<>'reserved' THEN RAISE EXCEPTION 'RESERVATION_NOT_ACTIVE'; END IF;
 PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I' AND distribution_enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_EDITION_NOT_ACTIVE'; END IF;
 UPDATE ajine_private.mystery_release_supply SET reserved_count=reserved_count-1,confirmed_count=confirmed_count+1 WHERE release_id=r.release_id AND reserved_count>0;
 IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_SUPPLY_MISMATCH'; END IF;
 a:=gen_random_uuid();
 UPDATE ajine_private.macro_reservations SET status='confirmed',confirmed_at=clock_timestamp(),assignment_ref=a WHERE reservation_id=p_reservation;
 RETURN a;
END;
$$;
REVOKE ALL ON FUNCTION ajine_private.confirm_macro_unit(uuid) FROM PUBLIC;
-- Keep installer ownership because managed PostgreSQL users may not SET ROLE to
-- macro_reservation_writer. SECURITY DEFINER still runs with function-owner rights.
-- No EXECUTE grant is made to any application or public role.
-- A separately reviewed privileged deployment can assign a dedicated function
-- owner in environments that support SET ROLE; this migration is install-only.
COMMIT;
