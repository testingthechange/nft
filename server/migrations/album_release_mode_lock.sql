BEGIN;
ALTER TABLE public."AJINE_Album_Campaigns"
 ADD COLUMN IF NOT EXISTS release_type_locked boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS locked_release_type text,
 ADD COLUMN IF NOT EXISTS release_type_locked_at timestamptz,
 ADD COLUMN IF NOT EXISTS release_type_lock_reference text;
ALTER TABLE public."AJINE_Album_Campaigns" ADD CONSTRAINT album_release_lock_consistent CHECK (
 (NOT release_type_locked AND locked_release_type IS NULL AND release_type_locked_at IS NULL AND release_type_lock_reference IS NULL)
 OR (release_type_locked AND locked_release_type IS NOT NULL AND locked_release_type IN ('standard','arena') AND release_type IS NOT NULL AND release_type=locked_release_type AND release_type_locked_at IS NOT NULL AND release_type_lock_reference IS NOT NULL AND length(trim(release_type_lock_reference))>0)
);
CREATE FUNCTION public.guard_album_release_mode_lock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.release_type_locked THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'ALBUM_RELEASE_MODE_LOCKED'; END IF;
  IF NEW.release_type IS DISTINCT FROM OLD.release_type OR NEW.locked_release_type IS DISTINCT FROM OLD.locked_release_type OR NEW.release_type_locked IS DISTINCT FROM OLD.release_type_locked OR NEW.release_type_locked_at IS DISTINCT FROM OLD.release_type_locked_at OR NEW.release_type_lock_reference IS DISTINCT FROM OLD.release_type_lock_reference OR NEW.album_id IS DISTINCT FROM OLD.album_id THEN
   RAISE EXCEPTION 'ALBUM_RELEASE_MODE_LOCKED';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.release_type_locked AND NOT OLD.release_type_locked AND NEW.release_type IS DISTINCT FROM OLD.release_type THEN RAISE EXCEPTION 'ALBUM_RELEASE_MODE_CHANGED_DURING_LOCK'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_album_release_mode_lock BEFORE UPDATE OR DELETE ON public."AJINE_Album_Campaigns" FOR EACH ROW EXECUTE FUNCTION public.guard_album_release_mode_lock();
COMMIT;
