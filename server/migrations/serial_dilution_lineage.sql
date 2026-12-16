-- New serial workflow only. Old Sandbox batch records are intentionally not migrated or fabricated.
CREATE TABLE IF NOT EXISTS ajine_private.serial_dilution_submissions (
 request_id integer PRIMARY KEY REFERENCES public."AJINE_Macro_Allocation_Requests"(id),
 collection_code text NOT NULL UNIQUE,
 requested_quantity bigint NOT NULL CHECK(requested_quantity>0 AND requested_quantity<=40000000),
 blueprint jsonb NOT NULL CHECK(jsonb_typeof(blueprint)='array'),
 captured_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON ajine_private.serial_dilution_submissions FROM PUBLIC;

CREATE OR REPLACE FUNCTION ajine_private.capture_serial_dilution_blueprint() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE bp jsonb; n bigint; q numeric; valid boolean;
BEGIN
 IF NEW.allocation_status IS DISTINCT FROM 'serial_submitted' OR OLD.allocation_status IS NOT DISTINCT FROM NEW.allocation_status THEN RETURN NEW; END IF;
 SELECT jsonb_agg(jsonb_build_object('releaseCode',r.release_code,'characterCode',ch.character_code,'rarityTier',r.rarity_tier,
   'quantity',r.lifetime_max_supply,'frontArtwork',ch.artwork::text,'customBackArtwork',ch.custom_back_artwork::text,
   'releaseId',r.id::text,'characterId',ch.id::text) ORDER BY r.release_code),
  count(*),coalesce(sum(r.lifetime_max_supply),0),
  coalesce(bool_and((r.release_code ~ '^[A-Z0-9][A-Z0-9-]{0,79}$' AND ch.character_code ~ '^[A-Z0-9][A-Z0-9-]{0,79}$'
    AND r.lifetime_max_supply>0 AND r.rarity_tier IS NOT NULL AND ch.artwork IS NOT NULL
    AND EXISTS(SELECT 1 FROM public.directus_files f WHERE f.id=ch.artwork)) IS TRUE),false)
 INTO bp,n,q,valid
 FROM public."AJINE_Master_Collections" c JOIN public."AJINE_Characters" ch ON ch.master_collection=c.id
 JOIN public."AJINE_Master_Releases" r ON r.character=ch.id
 WHERE c.id=NEW.master_collection AND c.collection_code=NEW.collection_code;
 IF NEW.collection_code !~ '^[A-Z0-9][A-Z0-9-]{0,79}$' OR n=0 OR q<>NEW.requested_inventory_qty OR valid IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'SERIAL_DILUTION_BLUEPRINT_OR_FRONT_ARTWORK_INVALID'; END IF;
 IF (SELECT count(DISTINCT elem->>'releaseCode') FROM jsonb_array_elements(bp) elem)<>n
 THEN RAISE EXCEPTION 'SERIAL_DILUTION_RELEASE_CODE_DUPLICATE'; END IF;
 INSERT INTO ajine_private.serial_dilution_submissions(request_id,collection_code,requested_quantity,blueprint)
 VALUES(NEW.id,NEW.collection_code,NEW.requested_inventory_qty,bp);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION ajine_private.capture_serial_dilution_blueprint() FROM PUBLIC;
DROP TRIGGER IF EXISTS macro_capture_serial_dilution_blueprint ON public."AJINE_Macro_Allocation_Requests";
CREATE TRIGGER macro_capture_serial_dilution_blueprint AFTER UPDATE OF allocation_status
 ON public."AJINE_Macro_Allocation_Requests" FOR EACH ROW EXECUTE FUNCTION ajine_private.capture_serial_dilution_blueprint();

CREATE OR REPLACE FUNCTION ajine_private.reject_serial_dilution_snapshot_change() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SERIAL_DILUTION_BLUEPRINT_IMMUTABLE'; END $$;
REVOKE ALL ON FUNCTION ajine_private.reject_serial_dilution_snapshot_change() FROM PUBLIC;
DROP TRIGGER IF EXISTS serial_dilution_snapshot_immutable ON ajine_private.serial_dilution_submissions;
CREATE TRIGGER serial_dilution_snapshot_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
 ON ajine_private.serial_dilution_submissions FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.reject_serial_dilution_snapshot_change();

-- The lineage is the single future serial-replacement record, not another inventory pool.
CREATE TABLE IF NOT EXISTS public."Dilution_Serial_Log" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id integer NOT NULL REFERENCES ajine_private.serial_dilution_submissions(request_id),
 transaction_ref uuid NOT NULL,
 source_collection text NOT NULL CHECK(source_collection='STREET-PHARAOHS'),
 source_release text NOT NULL,
 source_character text NOT NULL,
 source_serial text NOT NULL UNIQUE,
 source_rarity text NOT NULL CHECK(source_rarity='Common'),
 destination_collection text NOT NULL CHECK(destination_collection<>'STREET-PHARAOHS'),
 destination_release text NOT NULL,
 destination_character text NOT NULL,
 destination_serial text NOT NULL UNIQUE,
 destination_rarity text NOT NULL,
 macro_intake_rarity text NOT NULL CHECK(macro_intake_rarity='Common'),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 CHECK(source_serial<>destination_serial)
);
REVOKE ALL ON public."Dilution_Serial_Log" FROM PUBLIC;
-- No writes until all consumers can resolve replacement serials.
CREATE OR REPLACE FUNCTION ajine_private.guard_dilution_serial_log() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'DILUTION_SERIAL_LOG_EXECUTION_DISABLED'; END $$;
REVOKE ALL ON FUNCTION ajine_private.guard_dilution_serial_log() FROM PUBLIC;
DROP TRIGGER IF EXISTS dilution_serial_log_locked ON public."Dilution_Serial_Log";
CREATE TRIGGER dilution_serial_log_locked BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE
 ON public."Dilution_Serial_Log" FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.guard_dilution_serial_log();

INSERT INTO public.directus_collections(collection,icon,note,hidden,singleton)
 VALUES('Dilution_Serial_Log','link','AJINE serial dilution lineage: original Common to replacement serial. Execution disabled until verified.',false,false)
 ON CONFLICT(collection) DO NOTHING;
INSERT INTO public.directus_fields(collection,field,interface,readonly,hidden,required,sort)
 SELECT c.table_name,c.column_name,CASE WHEN c.column_name='id' THEN NULL WHEN c.data_type LIKE 'timestamp%' THEN 'datetime' ELSE 'input' END,
 true,c.column_name='id',false,c.ordinal_position
 FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name='Dilution_Serial_Log'
 AND NOT EXISTS(SELECT 1 FROM public.directus_fields f WHERE f.collection=c.table_name AND f.field=c.column_name);
INSERT INTO public.directus_presets(collection,layout,layout_query)
 SELECT 'Dilution_Serial_Log','tabular','{"tabular":{"fields":["source_serial","destination_serial","destination_collection","destination_character","destination_rarity","macro_intake_rarity","request_id","recorded_at"],"page":1}}'::json
 WHERE NOT EXISTS(SELECT 1 FROM public.directus_presets WHERE collection='Dilution_Serial_Log' AND bookmark IS NULL AND "user" IS NULL AND role IS NULL);
