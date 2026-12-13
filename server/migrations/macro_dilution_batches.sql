-- Apply only after macro_diluter_v2.sql. No inventory is provisioned here.
BEGIN;
CREATE TABLE ajine_private.macro_dilution_batches (
 event_id uuid PRIMARY KEY,
 source_release uuid NOT NULL REFERENCES ajine_private.macro_root_releases(release_id),
 collection_code text NOT NULL CHECK(length(btrim(collection_code)) BETWEEN 1 AND 200),
 quantity bigint NOT NULL CHECK(quantity>0),
 releases jsonb NOT NULL CHECK(jsonb_typeof(releases)='array'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ajine_private.macro_dilution_batch_releases (
 release_id uuid PRIMARY KEY REFERENCES ajine_private.mystery_release_supply(release_id),
 event_id uuid NOT NULL REFERENCES ajine_private.macro_dilution_batches(event_id),
 character_code text NOT NULL CHECK(length(btrim(character_code)) BETWEEN 1 AND 200),
 collection_rarity text NOT NULL CHECK(length(btrim(collection_rarity)) BETWEEN 1 AND 100),
 quantity bigint NOT NULL CHECK(quantity>0)
);
CREATE FUNCTION ajine_private.reject_dilution_batch_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'DILUTION_BATCH_IMMUTABLE'; END $$;
CREATE TRIGGER immutable_batch BEFORE UPDATE OR DELETE ON ajine_private.macro_dilution_batches FOR EACH ROW EXECUTE FUNCTION ajine_private.reject_dilution_batch_change();
CREATE TRIGGER immutable_batch_release BEFORE UPDATE OR DELETE ON ajine_private.macro_dilution_batch_releases FOR EACH ROW EXECUTE FUNCTION ajine_private.reject_dilution_batch_change();
CREATE FUNCTION ajine_private.inject_macro_batch(p_event uuid,p_source uuid,p_collection text,p_releases jsonb)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE s ajine_private.mystery_release_supply%ROWTYPE;
 prior ajine_private.macro_dilution_batches%ROWTYPE;
 item record; total bigint; n bigint; distinct_n bigint;
BEGIN
 IF p_event IS NULL OR p_source IS NULL OR p_collection IS NULL OR length(btrim(p_collection)) NOT BETWEEN 1 AND 200 OR jsonb_typeof(p_releases) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_BATCH'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_event::text,0));
 SELECT * INTO prior FROM ajine_private.macro_dilution_batches WHERE event_id=p_event;
 IF FOUND THEN
  IF ROW(prior.source_release,prior.collection_code,prior.releases) IS DISTINCT FROM ROW(p_source,p_collection,p_releases) THEN RAISE EXCEPTION 'BATCH_REPLAY_MISMATCH'; END IF;
  RETURN prior.quantity;
 END IF;
 SELECT count(*),count(DISTINCT release_id),sum(quantity) INTO n,distinct_n,total
 FROM jsonb_to_recordset(p_releases) AS x(release_id uuid,character_code text,collection_rarity text,quantity bigint);
 IF n=0 OR n<>distinct_n OR total IS NULL OR total<=0 OR EXISTS(
 SELECT 1 FROM jsonb_to_recordset(p_releases) AS x(release_id uuid,character_code text,collection_rarity text,quantity bigint)
 WHERE quantity IS NULL OR quantity<=0 OR character_code IS NULL OR length(btrim(character_code)) NOT BETWEEN 1 AND 200 OR collection_rarity IS NULL OR length(btrim(collection_rarity)) NOT BETWEEN 1 AND 100
 ) THEN RAISE EXCEPTION 'INVALID_BATCH_RELEASES'; END IF;
 SELECT * INTO STRICT s FROM ajine_private.mystery_release_supply WHERE release_id=p_source FOR UPDATE;
 IF s.rarity_tier='Ultimate' OR total>=s.lifetime_max_supply OR total>s.lifetime_max_supply-s.reserved_count-s.confirmed_count THEN RAISE EXCEPTION 'INSUFFICIENT_TRANSFERABLE_SUPPLY'; END IF;
 INSERT INTO ajine_private.macro_dilution_batches(event_id,source_release,collection_code,quantity,releases) VALUES(p_event,p_source,p_collection,total,p_releases);
 -- Separate INSERT statements preserve V2 cumulative audit checks.
 FOR item IN SELECT * FROM jsonb_to_recordset(p_releases) AS x(release_id uuid,character_code text,collection_rarity text,quantity bigint) ORDER BY release_id LOOP
  INSERT INTO ajine_private.macro_dilution_transfers(request_id,source_release,target_release,quantity) VALUES(p_event::text||':'||item.release_id::text,p_source,item.release_id,item.quantity);
  INSERT INTO ajine_private.macro_dilution_batch_releases VALUES(item.release_id,p_event,item.character_code,item.collection_rarity,item.quantity);
 END LOOP;
 RETURN total;
END $$;
REVOKE ALL ON ajine_private.macro_dilution_batches,ajine_private.macro_dilution_batch_releases FROM PUBLIC;
REVOKE ALL ON FUNCTION ajine_private.inject_macro_batch(uuid,uuid,text,jsonb),ajine_private.reject_dilution_batch_change() FROM PUBLIC;
COMMIT;
