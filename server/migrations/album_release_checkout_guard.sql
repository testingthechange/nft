BEGIN;
CREATE TABLE public.ajine_album_release_checkout_guards (
 order_id uuid PRIMARY KEY,
 album_id text NOT NULL,
 manifest_id text NOT NULL,
 release_type text NOT NULL CHECK(release_type IN ('standard','arena')),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','paid','released')),
 created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.ajine_album_release_checkout_guards FROM PUBLIC;
CREATE INDEX ON public.ajine_album_release_checkout_guards(album_id) WHERE state IN ('pending','paid');
CREATE FUNCTION public.guard_album_release_checkout() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF EXISTS(SELECT 1 FROM public.ajine_album_release_checkout_guards WHERE album_id=OLD.album_id AND state IN ('pending','paid')) THEN RAISE EXCEPTION 'ALBUM_CHECKOUT_GUARDED'; END IF;
  RETURN OLD;
 END IF;
 IF NEW.release_type IS DISTINCT FROM OLD.release_type OR NEW.album_id IS DISTINCT FROM OLD.album_id OR NEW.manifest_id IS DISTINCT FROM OLD.manifest_id THEN
  IF EXISTS(SELECT 1 FROM public.ajine_album_release_checkout_guards WHERE album_id=OLD.album_id AND state IN ('pending','paid')) THEN RAISE EXCEPTION 'ALBUM_CHECKOUT_GUARDED'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_album_release_checkout BEFORE UPDATE OR DELETE ON public."AJINE_Album_Campaigns" FOR EACH ROW EXECUTE FUNCTION public.guard_album_release_checkout();
CREATE FUNCTION public.ajine_begin_album_release_checkout(p_order uuid,p_album text,p_manifest text,p_mode text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE c public."AJINE_Album_Campaigns"%ROWTYPE; g public.ajine_album_release_checkout_guards%ROWTYPE;
BEGIN
 SELECT * INTO STRICT c FROM public."AJINE_Album_Campaigns" WHERE album_id=p_album FOR UPDATE;
 IF p_mode IS NULL OR p_mode NOT IN ('standard','arena') OR c.release_type IS DISTINCT FROM p_mode OR c.manifest_id IS DISTINCT FROM p_manifest THEN RAISE EXCEPTION 'RELEASE_MODE_MISMATCH'; END IF;
 INSERT INTO public.ajine_album_release_checkout_guards(order_id,album_id,manifest_id,release_type) VALUES(p_order,p_album,p_manifest,p_mode) ON CONFLICT(order_id) DO NOTHING;
 SELECT * INTO STRICT g FROM public.ajine_album_release_checkout_guards WHERE order_id=p_order;
 IF g.album_id IS DISTINCT FROM p_album OR g.manifest_id IS DISTINCT FROM p_manifest OR g.release_type IS DISTINCT FROM p_mode OR g.state='released' THEN RAISE EXCEPTION 'CHECKOUT_GUARD_CONFLICT'; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.ajine_begin_album_release_checkout(uuid,text,text,text) FROM PUBLIC;
COMMIT;
