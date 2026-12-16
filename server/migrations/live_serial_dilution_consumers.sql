-- Immutable per-release artwork snapshots. Metadata, never an inventory pool.
CREATE TABLE IF NOT EXISTS ajine_private.dilution_artwork_snapshots(
 request_id integer NOT NULL REFERENCES ajine_private.serial_dilution_submissions(request_id),
 release_code text NOT NULL,collection_code text NOT NULL,character_code text NOT NULL,rarity_tier text NOT NULL,
 front_artwork uuid NOT NULL REFERENCES public.directus_files(id),
 back_artwork uuid NOT NULL REFERENCES public.directus_files(id),
 front_bytes bytea NOT NULL,back_bytes bytea NOT NULL,
 front_sha256 text NOT NULL,back_sha256 text NOT NULL,pair_sha256 text NOT NULL,
 captured_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(request_id,release_code),
 CHECK(octet_length(front_bytes) BETWEEN 1 AND 2250000 AND octet_length(back_bytes) BETWEEN 1 AND 2250000),
 CHECK(front_sha256=encode(sha256(front_bytes),'hex') AND back_sha256=encode(sha256(back_bytes),'hex') AND pair_sha256 ~ '^[a-f0-9]{64}$')
);
REVOKE ALL ON ajine_private.dilution_artwork_snapshots FROM PUBLIC;
CREATE OR REPLACE FUNCTION ajine_private.guard_dilution_artwork_snapshot() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' AND current_setting('ajine.serial_dilution_live',true)='yes' THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'DILUTION_ARTWORK_SNAPSHOT_IMMUTABLE';
END $$;
REVOKE ALL ON FUNCTION ajine_private.guard_dilution_artwork_snapshot() FROM PUBLIC;
DROP TRIGGER IF EXISTS dilution_artwork_snapshot_locked ON ajine_private.dilution_artwork_snapshots;
CREATE TRIGGER dilution_artwork_snapshot_locked BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ajine_private.dilution_artwork_snapshots
 FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.guard_dilution_artwork_snapshot();

-- Keep the rollback path intact. Live inserts are permitted only for a
-- transaction that proves every serial, sealed blueprint, immutable art and request.
CREATE OR REPLACE FUNCTION ajine_private.guard_dilution_serial_log() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' AND (current_setting('ajine.serial_dilution_rollback',true)='yes' OR current_setting('ajine.serial_dilution_live',true)='yes') THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'DILUTION_SERIAL_LOG_EXECUTION_DISABLED';
END $$;
REVOKE ALL ON FUNCTION ajine_private.guard_dilution_serial_log() FROM PUBLIC;
CREATE OR REPLACE FUNCTION ajine_private.block_dilution_serial_commit() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE expected bigint; actual bigint; q bigint; bp jsonb;
BEGIN
 IF current_setting('ajine.serial_dilution_live',true) IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'SERIAL_DILUTION_COMMIT_DISABLED'; END IF;
 SELECT r.requested_inventory_qty,s.blueprint INTO expected,bp
 FROM public."AJINE_Macro_Allocation_Requests" r JOIN ajine_private.serial_dilution_submissions s ON s.request_id=r.id
 WHERE r.id=NEW.request_id AND r.allocation_status='confirmed' AND r.collection_code=NEW.destination_collection
  AND r.source_collection_code='STREET-PHARAOHS' AND r.rarity_tier='Common' AND r.scheduler_enabled=false
  AND r.confirmed_inventory_qty=r.requested_inventory_qty AND s.requested_quantity=r.requested_inventory_qty
  AND r.macro_transfer_ref=NEW.transaction_ref::text AND r.executed_at IS NOT NULL;
 IF expected IS NULL THEN RAISE EXCEPTION 'SERIAL_DILUTION_LIVE_REQUEST_NOT_CONFIRMED'; END IF;
 IF EXISTS(SELECT 1 FROM ajine_private.macro_dilution_batches WHERE collection_code=NEW.destination_collection)
 THEN RAISE EXCEPTION 'SERIAL_DILUTION_LEGACY_BATCH_FORBIDDEN'; END IF;
 SELECT count(*) INTO actual FROM public."Dilution_Serial_Log" WHERE request_id=NEW.request_id AND transaction_ref=NEW.transaction_ref AND destination_collection=NEW.destination_collection;
 IF actual<>expected THEN RAISE EXCEPTION 'SERIAL_DILUTION_LIVE_QUANTITY_MISMATCH'; END IF;
 IF NOT EXISTS(SELECT 1 FROM ajine_private.collection1_inventory_journal j
  WHERE j.event_type='OPENING_BALANCE' AND j.account_code='INVENTORY_ASSET' AND j.rarity_tier='Common'
  AND j.release_code=NEW.source_release AND j.character_code=NEW.source_character AND j.collection_code='STREET-PHARAOHS'
  AND NEW.source_serial BETWEEN j.first_serial AND j.last_serial AND NEW.source_serial ~ ('^'||j.serial_prefix||'-[0-9]{9}$'))
 OR EXISTS(SELECT 1 FROM ajine_private.collection1_inventory_journal WHERE event_type='PRINT_CONFIRMED' AND account_code='INVENTORY_ASSET' AND card_serial_id=NEW.source_serial)
 THEN RAISE EXCEPTION 'SERIAL_DILUTION_LIVE_SOURCE_INVALID'; END IF;
 SELECT (e->>'quantity')::bigint INTO q FROM jsonb_array_elements(bp) e
 WHERE e->>'releaseCode'=NEW.destination_release AND e->>'characterCode'=NEW.destination_character AND e->>'rarityTier'=NEW.destination_rarity
 AND EXISTS(SELECT 1 FROM ajine_private.dilution_artwork_snapshots a WHERE a.request_id=NEW.request_id AND a.release_code=NEW.destination_release
  AND a.collection_code=NEW.destination_collection AND a.character_code=NEW.destination_character AND a.rarity_tier=NEW.destination_rarity
  AND a.front_artwork::text=e->>'frontArtwork' AND a.back_artwork::text=e->>'customBackArtwork');
 IF q IS NULL OR NEW.destination_serial !~ ('^'||NEW.destination_collection||'-'||NEW.destination_release||'-[0-9]{9}$') THEN RAISE EXCEPTION 'SERIAL_DILUTION_LIVE_BLUEPRINT_MISMATCH'; END IF;
 IF right(NEW.destination_serial,9)::bigint NOT BETWEEN 1 AND q
 OR (SELECT count(*) FROM public."Dilution_Serial_Log" WHERE request_id=NEW.request_id AND destination_release=NEW.destination_release)<>q
 THEN RAISE EXCEPTION 'SERIAL_DILUTION_LIVE_DESTINATION_RANGE_INVALID'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION ajine_private.block_dilution_serial_commit() FROM PUBLIC;
DROP TRIGGER IF EXISTS dilution_serial_commit_disabled ON public."Dilution_Serial_Log";
CREATE CONSTRAINT TRIGGER dilution_serial_commit_disabled AFTER INSERT ON public."Dilution_Serial_Log"
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ajine_private.block_dilution_serial_commit();

-- Queue only: serial_submitted deliberately cannot be picked up by the legacy draft scheduler.
CREATE UNIQUE INDEX IF NOT EXISTS macro_serial_submission_one_per_collection
 ON public."AJINE_Macro_Allocation_Requests"(collection_code)
 WHERE allocation_status='serial_submitted';

CREATE OR REPLACE FUNCTION ajine_private.guard_serial_dilution_submission() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE n bigint; q numeric; valid boolean;
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.allocation_status='serial_submitted' THEN RAISE EXCEPTION 'SERIAL_DILUTION_SUBMISSION_SEALED'; END IF;
  RETURN OLD;
 END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.allocation_status='serial_submitted' THEN RAISE EXCEPTION 'SERIAL_DILUTION_DRAFT_REQUIRED'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.allocation_status='serial_submitted' THEN
  -- Confirmation still requires all sealed lineage rows in the same guarded transaction.
  IF (current_setting('ajine.serial_dilution_rollback',true)='yes' OR current_setting('ajine.serial_dilution_live',true)='yes') AND NEW.allocation_status='confirmed'
   AND NEW.confirmed_inventory_qty=OLD.requested_inventory_qty AND NEW.macro_transfer_ref IS NOT NULL
   AND NEW.executed_at IS NOT NULL AND NEW.scheduler_enabled=false
   AND (to_jsonb(NEW)-ARRAY['allocation_status','confirmed_inventory_qty','macro_transfer_ref','executed_at'])=
       (to_jsonb(OLD)-ARRAY['allocation_status','confirmed_inventory_qty','macro_transfer_ref','executed_at'])
   AND (SELECT count(*) FROM public."Dilution_Serial_Log" l WHERE l.request_id=OLD.id AND l.transaction_ref::text=NEW.macro_transfer_ref::text AND l.destination_collection=OLD.collection_code)=OLD.requested_inventory_qty
  THEN RETURN NEW; END IF;
  IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'SERIAL_DILUTION_SUBMISSION_SEALED'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.allocation_status IS DISTINCT FROM 'serial_submitted' THEN RETURN NEW; END IF;
 IF OLD.allocation_status IS DISTINCT FROM 'draft' OR NEW.confirmed_inventory_qty IS DISTINCT FROM 0
 OR NEW.macro_transfer_ref IS NOT NULL OR NEW.executed_at IS NOT NULL
 OR NEW.scheduler_enabled IS DISTINCT FROM false OR NEW.scheduled_injection_at IS NOT NULL
 OR NEW.edition_code IS DISTINCT FROM 'GLOBAL-MACRO-I' OR NEW.rarity_tier IS DISTINCT FROM 'Common'
 OR NEW.source_collection_code IS DISTINCT FROM 'STREET-PHARAOHS' OR NEW.collection_code='STREET-PHARAOHS'
 OR NEW.requested_inventory_qty<=0 OR NEW.requested_inventory_qty>40000000
 OR NEW.master_collection IS NULL
 OR (to_jsonb(NEW)-'allocation_status') IS DISTINCT FROM (to_jsonb(OLD)-'allocation_status')
 THEN RAISE EXCEPTION 'SERIAL_DILUTION_DRAFT_NOT_ELIGIBLE'; END IF;
 -- A historical destination must not be diluted a second time by this new control.
 IF EXISTS(SELECT 1 FROM ajine_private.macro_dilution_batches b WHERE b.collection_code=NEW.collection_code)
 OR EXISTS(SELECT 1 FROM public."AJINE_Macro_Allocation_Requests" r WHERE r.collection_code=NEW.collection_code AND r.id<>NEW.id AND r.allocation_status='confirmed')
 THEN RAISE EXCEPTION 'SERIAL_DILUTION_DESTINATION_ALREADY_CONFIRMED'; END IF;
 SELECT count(*),coalesce(sum(r.lifetime_max_supply),0),coalesce(bool_and((r.status='draft' AND r.distribution_enabled=false AND r.lifetime_max_supply>0 AND r.rarity_tier IS NOT NULL AND ch.character_code IS NOT NULL) IS TRUE),false)
 INTO n,q,valid
 FROM public."AJINE_Master_Collections" c
 JOIN public."AJINE_Characters" ch ON ch.master_collection=c.id
 JOIN public."AJINE_Master_Releases" r ON r.character=ch.id
 WHERE c.id=NEW.master_collection AND c.collection_code=NEW.collection_code AND c.status='draft' AND c.distribution_enabled=false;
 IF n=0 OR q<>NEW.requested_inventory_qty OR valid IS DISTINCT FROM true THEN RAISE EXCEPTION 'SERIAL_DILUTION_BLUEPRINT_QUANTITY_MISMATCH'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ajine_private.guard_serial_dilution_submission() FROM PUBLIC;
DROP TRIGGER IF EXISTS macro_serial_dilution_submission_guard ON public."AJINE_Macro_Allocation_Requests";
CREATE TRIGGER macro_serial_dilution_submission_guard BEFORE INSERT OR UPDATE OR DELETE
 ON public."AJINE_Macro_Allocation_Requests" FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_serial_dilution_submission();

