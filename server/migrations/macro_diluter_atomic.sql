BEGIN;
LOCK TABLE ajine_private.mystery_release_supply IN ACCESS EXCLUSIVE MODE;
CREATE FUNCTION ajine_private.reject_dilution_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'DILUTION_HISTORY_IMMUTABLE'; END $$;
CREATE TRIGGER macro_dilution_immutable BEFORE UPDATE OR DELETE ON ajine_private.macro_dilution_transfers FOR EACH ROW EXECUTE FUNCTION ajine_private.reject_dilution_edit();
CREATE FUNCTION ajine_private.transfer_macro_capacity(p_request text,p_edition text,p_tier text,p_source uuid,p_target uuid,p_quantity bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,ajine_private AS $$
DECLARE s ajine_private.mystery_release_supply%ROWTYPE;
 prior ajine_private.macro_dilution_transfers%ROWTYPE;
BEGIN
 -- Owner-only maintenance operation; serialize against all reservations and provisioning.
 LOCK TABLE ajine_private.mystery_release_supply IN ACCESS EXCLUSIVE MODE;
 IF p_request IS NULL OR length(btrim(p_request)) NOT BETWEEN 1 AND 200 OR p_edition IS NULL OR p_tier IS NULL OR p_tier='Ultimate' OR p_source IS NULL OR p_target IS NULL OR p_source=p_target OR p_quantity IS NULL OR p_quantity<=0 THEN RAISE EXCEPTION 'INVALID_DILUTION'; END IF;
 SELECT * INTO prior FROM ajine_private.macro_dilution_transfers WHERE request_id=p_request;
 IF FOUND THEN
  IF ROW(prior.edition_code,prior.rarity_tier,prior.source_release,prior.target_release,prior.quantity) IS DISTINCT FROM ROW(p_edition,p_tier,p_source,p_target,p_quantity) THEN RAISE EXCEPTION 'DILUTION_REQUEST_CONFLICT'; END IF;
  RETURN false;
 END IF;
 SELECT * INTO STRICT s FROM ajine_private.mystery_release_supply WHERE release_id=p_source FOR UPDATE;
 IF s.edition_code<>p_edition OR s.rarity_tier<>p_tier THEN RAISE EXCEPTION 'DILUTION_LAYER_MISMATCH'; END IF;
 IF EXISTS(SELECT 1 FROM ajine_private.macro_dilution_transfers WHERE target_release=p_source) THEN RAISE EXCEPTION 'DILUTION_SOURCE_NOT_ROOT'; END IF;
 IF p_quantity>s.lifetime_max_supply-s.reserved_count-s.confirmed_count OR p_quantity>=s.lifetime_max_supply THEN RAISE EXCEPTION 'INSUFFICIENT_TRANSFERABLE_SUPPLY'; END IF;
 IF EXISTS(SELECT 1 FROM ajine_private.mystery_release_supply WHERE release_id=p_target) THEN RAISE EXCEPTION 'DILUTION_TARGET_EXISTS'; END IF;
 PERFORM 1 FROM ajine_private.macro_edition_budget WHERE edition_code=p_edition FOR UPDATE;
 -- Transactional DDL under exclusive lock. Only the table owner can execute this.
 -- No other session can access supply while the guard is disabled.
 ALTER TABLE ajine_private.mystery_release_supply DISABLE TRIGGER guard_macro_supply;
 UPDATE ajine_private.mystery_release_supply SET lifetime_max_supply=lifetime_max_supply-p_quantity WHERE release_id=p_source;
 ALTER TABLE ajine_private.mystery_release_supply ENABLE TRIGGER guard_macro_supply;
 UPDATE ajine_private.macro_rarity_budget SET provisioned=provisioned-p_quantity WHERE edition_code=p_edition AND rarity_tier=p_tier;
 INSERT INTO ajine_private.mystery_release_supply(release_id,edition_code,rarity_tier,lifetime_max_supply) VALUES(p_target,p_edition,p_tier,p_quantity);
 INSERT INTO ajine_private.macro_dilution_transfers(request_id,edition_code,rarity_tier,source_release,target_release,quantity) VALUES(p_request,p_edition,p_tier,p_source,p_target,p_quantity);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION ajine_private.transfer_macro_capacity(text,text,text,uuid,uuid,bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION ajine_private.reject_dilution_edit() FROM PUBLIC;
COMMIT;
