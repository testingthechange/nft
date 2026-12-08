BEGIN;
-- Commercial Directus only. Existing publication replacement is deliberately
-- restricted to holding rows; live publications require a separate workflow.
DO $$ BEGIN
 IF to_regclass('public.player_manifests') IS NULL OR to_regclass('public."AJINE_Album_Campaigns"') IS NOT NULL OR to_regclass('public.orders') IS NULL OR to_regclass('public.ajine_album_arena_orders') IS NULL OR to_regclass('public.ajine_album_arena_checkout_attempts') IS NULL THEN RAISE EXCEPTION 'WRONG_DATABASE_OR_MISSING_GUARDS'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.ajine_commercial_publication_pending() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sid text;
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.share_id IS NULL OR NEW.share_id !~ '^share_[0-9]+
 ELSIF NEW."publishId" IS DISTINCT FROM OLD."publishId" THEN
  sid := OLD.share_id::text;
  IF sid IS NULL OR sid !~ '^share_[0-9]+$' OR NEW.share_id IS DISTINCT FROM OLD.share_id OR OLD.status_ IS DISTINCT FROM 'holding' OR NEW.status_ IS DISTINCT FROM 'holding' THEN
   RAISE EXCEPTION 'PUBLICATION_REPLACEMENT_REQUIRES_REVIEW';
  END IF;
  -- Locks wait for concurrent order inserts to commit before inspection.
  LOCK TABLE public.orders, public.ajine_album_arena_orders,
             public.ajine_album_arena_checkout_attempts IN SHARE MODE;
  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.share_id::text = sid)
   OR EXISTS (SELECT 1 FROM public.ajine_album_arena_orders o WHERE o.album_id = 'ALBUM-BETA-' || sid)
   OR EXISTS (SELECT 1 FROM public.ajine_album_arena_checkout_attempts a WHERE a.album_id = 'ALBUM-BETA-' || sid) THEN
   RAISE EXCEPTION 'PUBLICATION_PURCHASE_HISTORY_EXISTS';
  END IF;
  NEW.release_type := 'pending';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ajine_commercial_publication_pending ON public.player_manifests;
CREATE TRIGGER ajine_commercial_publication_pending BEFORE INSERT OR UPDATE ON public.player_manifests FOR EACH ROW EXECUTE FUNCTION public.ajine_commercial_publication_pending();
COMMIT;
 THEN
   RAISE EXCEPTION 'PUBLICATION_REQUIRES_VALID_SHARE_ID';
  END IF;
  -- Serialize the purchase-history check against concurrent inserts into
  -- all three order tables without requiring changes to their writers.
  -- This is intentionally a table-level lock; review checkout impact.
  LOCK TABLE public.orders, public.ajine_album_arena_orders,
             public.ajine_album_arena_checkout_attempts IN SHARE MODE;
  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.share_id::text = NEW.share_id::text)
   OR EXISTS (SELECT 1 FROM public.ajine_album_arena_orders o WHERE o.album_id = 'ALBUM-BETA-' || NEW.share_id::text)
   OR EXISTS (SELECT 1 FROM public.ajine_album_arena_checkout_attempts a WHERE a.album_id = 'ALBUM-BETA-' || NEW.share_id::text) THEN
   RAISE EXCEPTION 'PUBLICATION_PURCHASE_HISTORY_EXISTS';
  END IF;
  NEW.release_type := 'pending';
 ELSIF NEW."publishId" IS DISTINCT FROM OLD."publishId" THEN
  sid := OLD.share_id::text;
  IF sid IS NULL OR sid !~ '^share_[0-9]+$' OR NEW.share_id IS DISTINCT FROM OLD.share_id OR OLD.status_ IS DISTINCT FROM 'holding' OR NEW.status_ IS DISTINCT FROM 'holding' THEN
   RAISE EXCEPTION 'PUBLICATION_REPLACEMENT_REQUIRES_REVIEW';
  END IF;
  IF EXISTS (SELECT 1 FROM public.orders o WHERE o.share_id::text = sid)
   OR EXISTS (SELECT 1 FROM public.ajine_album_arena_orders o WHERE o.album_id = 'ALBUM-BETA-' || sid)
   OR EXISTS (SELECT 1 FROM public.ajine_album_arena_checkout_attempts a WHERE a.album_id = 'ALBUM-BETA-' || sid) THEN
   RAISE EXCEPTION 'PUBLICATION_PURCHASE_HISTORY_EXISTS';
  END IF;
  NEW.release_type := 'pending';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS ajine_commercial_publication_pending ON public.player_manifests;
CREATE TRIGGER ajine_commercial_publication_pending BEFORE INSERT OR UPDATE ON public.player_manifests FOR EACH ROW EXECUTE FUNCTION public.ajine_commercial_publication_pending();
COMMIT;
