BEGIN;
-- Commercial Directus PostgreSQL only.
-- The checkout writers must be audited for consistent publication identity
-- verification before relying on this migration as an end-to-end guarantee.
DO $migration$
BEGIN
  IF to_regclass('public.player_manifests') IS NULL
    OR to_regclass('public."AJINE_Album_Campaigns"') IS NOT NULL
    OR to_regclass('public.orders') IS NULL
    OR to_regclass('public.ajine_album_arena_orders') IS NULL
    OR to_regclass('public.ajine_album_arena_checkout_attempts') IS NULL
  THEN
    RAISE EXCEPTION 'WRONG_DATABASE_OR_MISSING_GUARDS';
  END IF;
END
$migration$;

CREATE OR REPLACE FUNCTION public.ajine_commercial_publication_pending()
RETURNS trigger LANGUAGE plpgsql AS $trigger$
DECLARE
  sid text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    sid := NEW.share_id::text;
    IF sid IS NULL OR sid !~ '^share_[0-9]+$' THEN
      RAISE EXCEPTION 'PUBLICATION_REQUIRES_VALID_SHARE_ID';
    END IF;
  ELSIF NEW."publishId" IS DISTINCT FROM OLD."publishId" THEN
    sid := OLD.share_id::text;
    IF sid IS NULL
      OR sid !~ '^share_[0-9]+$'
      OR NEW.share_id IS DISTINCT FROM OLD.share_id
      OR OLD.status_ IS NULL
      OR OLD.status_ NOT IN ('holding', 'live')
      OR NEW.status_ IS DISTINCT FROM 'holding'
    THEN
      RAISE EXCEPTION 'PUBLICATION_REPLACEMENT_REQUIRES_REVIEW';
    END IF;
  ELSE
    RETURN NEW;
  END IF;

  -- Wait for currently writing checkout transactions before checking history.
  -- Coarse table locks can delay writers; this still requires the checkout
  -- writers to validate publication identity before payment finalization.
  LOCK TABLE public.orders, public.ajine_album_arena_orders,
             public.ajine_album_arena_checkout_attempts IN SHARE MODE;

  IF EXISTS (
    SELECT 1 FROM public.orders AS o WHERE o.share_id::text = sid
  ) OR EXISTS (
    SELECT 1 FROM public.ajine_album_arena_orders AS o
    WHERE o.album_id = 'ALBUM-BETA-' || sid
  ) OR EXISTS (
    SELECT 1 FROM public.ajine_album_arena_checkout_attempts AS a
    WHERE a.album_id = 'ALBUM-BETA-' || sid
  ) THEN
    RAISE EXCEPTION 'PUBLICATION_PURCHASE_HISTORY_EXISTS';
  END IF;

  NEW.release_type := 'pending';
  RETURN NEW;
END
$trigger$;

DROP TRIGGER IF EXISTS ajine_commercial_publication_pending
  ON public.player_manifests;
CREATE TRIGGER ajine_commercial_publication_pending
  BEFORE INSERT OR UPDATE ON public.player_manifests
  FOR EACH ROW
  EXECUTE FUNCTION public.ajine_commercial_publication_pending();
COMMIT;
