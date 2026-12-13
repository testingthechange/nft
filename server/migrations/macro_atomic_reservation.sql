BEGIN;
CREATE ROLE macro_reservation_writer NOLOGIN NOINHERIT;
GRANT USAGE ON SCHEMA ajine_private TO macro_reservation_writer;
GRANT SELECT, INSERT ON ajine_private.macro_reservations TO macro_reservation_writer;
GRANT SELECT, UPDATE(reserved_count) ON ajine_private.mystery_release_supply TO macro_reservation_writer;
GRANT SELECT, UPDATE(distribution_enabled) ON ajine_private.macro_edition_budget TO macro_reservation_writer;
-- Keep the ledger closed to ordinary writes. Only the table owner may
-- execute the reservation function; runtime entitlement is not wired.
-- Replace the temporary blanket guard with an owner-only insert guard.
-- Updates, deletes and truncation remain prohibited.
CREATE OR REPLACE FUNCTION ajine_private.block_macro_reservation_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $
BEGIN
 IF TG_OP='INSERT' AND current_user='macro_reservation_writer' THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'MACRO_RESERVATION_MUTATION_FORBIDDEN';
END $;
CREATE FUNCTION ajine_private.reserve_macro_unit(p_request text,p_source text,p_registration text,p_release uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE existing ajine_private.macro_reservations%ROWTYPE;
 supply ajine_private.mystery_release_supply%ROWTYPE;
 result_id uuid;
BEGIN
 IF current_user<>'macro_reservation_writer' THEN RAISE EXCEPTION 'MACRO_OWNER_REQUIRED'; END IF;
 IF p_request IS NULL OR length(btrim(p_request)) NOT BETWEEN 1 AND 200
 OR p_registration IS NULL OR length(btrim(p_registration)) NOT BETWEEN 1 AND 200
 OR p_source IS NULL OR p_source NOT IN ('original_mystery','second_chance')
 OR p_release IS NULL THEN RAISE EXCEPTION 'INVALID_MACRO_RESERVATION'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('macro-request:'||p_request,0));
 SELECT * INTO existing FROM ajine_private.macro_reservations WHERE request_id=p_request;
 IF FOUND THEN
 IF ROW(existing.generator_source,existing.registration_id,existing.release_id)
 IS DISTINCT FROM ROW(p_source,p_registration,p_release) THEN RAISE EXCEPTION 'MACRO_REQUEST_CONFLICT'; END IF;
 IF existing.status='released' THEN RAISE EXCEPTION 'MACRO_REQUEST_RELEASED'; END IF;
 RETURN existing.reservation_id;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('macro-registration:'||p_source||':'||p_registration,1));
 IF EXISTS(SELECT 1 FROM ajine_private.macro_reservations WHERE registration_id=p_registration AND generator_source=p_source AND status IN ('reserved','confirmed')) THEN
 RAISE EXCEPTION 'MACRO_REGISTRATION_ALREADY_RESERVED'; END IF;
 SELECT * INTO supply FROM ajine_private.mystery_release_supply WHERE release_id=p_release FOR UPDATE;
 IF NOT FOUND OR supply.edition_code<>'GLOBAL-MACRO-I' THEN RAISE EXCEPTION 'MACRO_RELEASE_NOT_FOUND'; END IF;
 -- Explicitly exclude isolated test stock; runtime eligibility still required.
 IF p_release='a2546882-cd1d-4a57-abdf-50d315a462d1'::uuid THEN RAISE EXCEPTION 'MACRO_TEST_RELEASE_FORBIDDEN'; END IF;
 PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code=supply.edition_code AND distribution_enabled FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'MACRO_EDITION_NOT_ACTIVE'; END IF;
 IF supply.reserved_count+supply.confirmed_count>=supply.lifetime_max_supply THEN RAISE EXCEPTION 'MACRO_SUPPLY_EXHAUSTED'; END IF;
 UPDATE ajine_private.mystery_release_supply SET reserved_count=reserved_count+1 WHERE release_id=p_release;
 INSERT INTO ajine_private.macro_reservations(request_id,generator_source,registration_id,release_id,rarity_tier)
 VALUES(p_request,p_source,p_registration,p_release,supply.rarity_tier) RETURNING reservation_id INTO result_id;
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION ajine_private.reserve_macro_unit(text,text,text,uuid) FROM PUBLIC;
GRANT CREATE ON SCHEMA ajine_private TO macro_reservation_writer;
ALTER FUNCTION ajine_private.reserve_macro_unit(text,text,text,uuid) OWNER TO macro_reservation_writer;
REVOKE CREATE ON SCHEMA ajine_private FROM macro_reservation_writer;
GRANT EXECUTE ON FUNCTION ajine_private.reserve_macro_unit(text,text,text,uuid) TO ajine_nft_postgres_user;
COMMIT;
