BEGIN;
-- Trusted service only: caller must independently verify Stripe terminal state.
CREATE FUNCTION public.ajine_finish_album_release_checkout(p_order uuid,p_album text,p_manifest text,p_mode text,p_paid boolean) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE c public."AJINE_Album_Campaigns"%ROWTYPE; g public.ajine_album_release_checkout_guards%ROWTYPE;
BEGIN
 IF p_paid IS NULL THEN RAISE EXCEPTION 'PAYMENT_STATE_REQUIRED'; END IF;
 SELECT * INTO STRICT c FROM public."AJINE_Album_Campaigns" WHERE album_id=p_album FOR UPDATE;
 SELECT * INTO STRICT g FROM public.ajine_album_release_checkout_guards WHERE order_id=p_order FOR UPDATE;
 IF g.album_id IS DISTINCT FROM p_album OR g.manifest_id IS DISTINCT FROM p_manifest OR g.release_type IS DISTINCT FROM p_mode OR c.manifest_id IS DISTINCT FROM p_manifest OR c.release_type IS DISTINCT FROM p_mode THEN RAISE EXCEPTION 'CHECKOUT_GUARD_MISMATCH'; END IF;
 IF p_paid THEN
  IF g.state='released' THEN RAISE EXCEPTION 'RELEASED_GUARD'; END IF;
  IF NOT c.release_type_locked THEN
   UPDATE public."AJINE_Album_Campaigns" SET release_type_locked=true,locked_release_type=p_mode,release_type_locked_at=now(),release_type_lock_reference=p_order::text WHERE album_id=p_album;
  END IF;
  UPDATE public.ajine_album_release_checkout_guards SET state='paid' WHERE order_id=p_order;
 ELSE
  IF g.state='paid' THEN RAISE EXCEPTION 'PAID_GUARD_IMMUTABLE'; END IF;
  UPDATE public.ajine_album_release_checkout_guards SET state='released' WHERE order_id=p_order;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.ajine_finish_album_release_checkout(uuid,text,text,text,boolean) FROM PUBLIC;
COMMIT;
