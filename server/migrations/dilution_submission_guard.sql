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
  -- Temporary confirmation is permitted only inside the guarded rollback exchange.
  IF current_setting('ajine.serial_dilution_rollback',true)='yes' AND NEW.allocation_status='confirmed'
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

