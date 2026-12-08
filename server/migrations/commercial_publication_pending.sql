BEGIN;
-- Install ONLY on Commercial Directus PostgreSQL.
DO $$ BEGIN
 IF to_regclass('public.player_manifests') IS NULL OR to_regclass('public."AJINE_Album_Campaigns"') IS NOT NULL THEN RAISE EXCEPTION 'WRONG_DATABASE'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.ajine_commercial_publication_pending() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'INSERT' THEN
  NEW.release_type := 'pending';
 ELSIF NEW."publishId" IS DISTINCT FROM OLD."publishId" THEN
  NEW.release_type := 'pending';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ajine_commercial_publication_pending ON public.player_manifests;
CREATE TRIGGER ajine_commercial_publication_pending BEFORE INSERT OR UPDATE ON public.player_manifests FOR EACH ROW EXECUTE FUNCTION public.ajine_commercial_publication_pending();
COMMIT;
