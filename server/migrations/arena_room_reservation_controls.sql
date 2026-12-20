-- Admin draft controls and immutable reservation receipt. No room is opened here.
ALTER TABLE public."Arena_Rooms"
 ADD COLUMN IF NOT EXISTS entry_capacity integer CHECK(entry_capacity>0),
 ADD COLUMN IF NOT EXISTS price_cents integer NOT NULL DEFAULT 0 CHECK(price_cents>=0),
 ADD COLUMN IF NOT EXISTS claim_deadline timestamptz,
 ADD COLUMN IF NOT EXISTS micro_selection text NOT NULL DEFAULT 'common_sequential' CHECK(micro_selection IN ('common_sequential','recognized_sequential')),
 ADD COLUMN IF NOT EXISTS macro_selection text NOT NULL DEFAULT 'common' CHECK(macro_selection IN ('common','rare_and_above','Ultimate','Mega Grail','Ultra Grail','Grail','Legendary','Ultra Rare','Medium Rare','Rare')),
 ADD COLUMN IF NOT EXISTS offer_lines jsonb CHECK(offer_lines IS NULL OR jsonb_typeof(offer_lines)='array'),
 ADD COLUMN IF NOT EXISTS reservation_summary jsonb CHECK(reservation_summary IS NULL OR jsonb_typeof(reservation_summary)='object'),
 ADD COLUMN IF NOT EXISTS reservation_request jsonb CHECK(reservation_request IS NULL OR jsonb_typeof(reservation_request)='object'),
 ADD COLUMN IF NOT EXISTS reserved_pairs jsonb CHECK(reserved_pairs IS NULL OR jsonb_typeof(reserved_pairs)='array');
-- A zero purchase-offer price is an unpriced reservation, never free entry fulfillment.
ALTER TABLE ajine_private.arena_reserved_room_terms
 DROP CONSTRAINT IF EXISTS arena_reserved_room_terms_check,
 ADD CONSTRAINT arena_reserved_room_terms_check CHECK(
  (distribution_type='giveaway' AND price_cents=0) OR
  (distribution_type='purchase_offer' AND price_cents>=0));
CREATE OR REPLACE FUNCTION ajine_private.guard_arena_room_reservation_terms() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state IS DISTINCT FROM 'draft' OR NEW.reserved_pairs IS NOT NULL OR NEW.reservation_summary IS NOT NULL OR NEW.reservation_request IS NOT NULL THEN RAISE EXCEPTION 'ARENA_ROOM_DRAFT_REQUIRED'; END IF;
  RETURN NEW;
 END IF;
 -- Queue updates may change ONLY the request status, never the room terms.
 IF NEW.reservation_request IS DISTINCT FROM OLD.reservation_request THEN
  IF current_setting('ajine.arena_room_request',true) IS DISTINCT FROM 'yes'
   OR (to_jsonb(NEW)-'reservation_request') IS DISTINCT FROM (to_jsonb(OLD)-'reservation_request') THEN
   RAISE EXCEPTION 'ARENA_ROOM_REQUEST_AUTHORITY_REQUIRED';
  END IF;
  RETURN NEW;
 END IF;
 IF OLD.state='draft' AND OLD.reservation_request->>'status' IN ('pending','running')
  AND to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD)
  AND (current_setting('ajine.arena_room_reservation',true) IS DISTINCT FROM 'yes'
   OR NEW.state<>'reserved' OR NEW.reserved_pairs IS NULL
   OR (to_jsonb(NEW)-'state'-'reserved_pairs'-'reservation_summary') IS DISTINCT FROM (to_jsonb(OLD)-'state'-'reserved_pairs'-'reservation_summary')) THEN
  RAISE EXCEPTION 'ARENA_ROOM_REQUEST_TERMS_LOCKED';
 END IF;
 IF OLD.state<>'draft' AND OLD.reservation_request->>'status' IN ('pending','running') AND NEW.state IS DISTINCT FROM OLD.state THEN
  RAISE EXCEPTION 'ARENA_ROOM_REQUEST_TERMS_LOCKED';
 END IF;
 -- Only the asking price may change while a successful reservation is closed.
 -- Keep the sealed execution terms synchronized in this same transaction.
 IF OLD.state='reserved' AND NEW.state='reserved'
  AND NEW.price_cents IS DISTINCT FROM OLD.price_cents
  AND (to_jsonb(NEW)-'price_cents') IS NOT DISTINCT FROM (to_jsonb(OLD)-'price_cents') THEN
  IF OLD.reservation_request->>'status' IS DISTINCT FROM 'succeeded'
    OR (NEW.distribution_type='giveaway' AND NEW.price_cents<>0)
    OR (NEW.distribution_type='purchase_offer' AND NEW.price_cents<=0) THEN
   RAISE EXCEPTION 'ARENA_RESERVED_PRICE_INVALID';
  END IF;
  UPDATE ajine_private.arena_reserved_room_terms
    SET price_cents=NEW.price_cents WHERE room_id=OLD.id AND price_cents=OLD.price_cents;
  IF NOT FOUND THEN RAISE EXCEPTION 'ARENA_RESERVED_PRICE_TERMS_CONFLICT'; END IF;
  RETURN NEW;
 END IF;
 -- Administrative schedule correction before any entry or award; no pair changes.
 IF OLD.state='reserved' AND NEW.state='reserved'
  AND (NEW.drop_at IS DISTINCT FROM OLD.drop_at OR NEW.claim_deadline IS DISTINCT FROM OLD.claim_deadline)
  AND (to_jsonb(NEW)-'drop_at'-'claim_deadline') IS NOT DISTINCT FROM (to_jsonb(OLD)-'drop_at'-'claim_deadline') THEN
  IF current_setting('ajine.arena_room_reschedule',true) IS DISTINCT FROM 'yes'
   OR OLD.reservation_request->>'status' IS DISTINCT FROM 'succeeded'
   OR NEW.drop_at IS NULL OR NEW.drop_at<=clock_timestamp()
   OR NEW.claim_deadline IS NULL OR NEW.claim_deadline<=NEW.drop_at
   OR EXISTS(SELECT 1 FROM ajine_private.arena_reserved_room_entries WHERE room_id=OLD.id)
   OR EXISTS(SELECT 1 FROM ajine_private.arena_reserved_drop_runs WHERE room_id=OLD.id)
   OR EXISTS(SELECT 1 FROM ajine_private.arena_reserved_claim_checkout WHERE room_id=OLD.id)
   OR (SELECT count(*) FROM ajine_private.arena_paired_reservations WHERE room_id=OLD.id AND state='reserved')<>OLD.offer_quantity
  THEN RAISE EXCEPTION 'ARENA_ROOM_RESCHEDULE_NOT_ALLOWED'; END IF;
  UPDATE ajine_private.arena_reserved_room_terms
   SET drop_at=NEW.drop_at,claim_deadline=NEW.claim_deadline
   WHERE room_id=OLD.id AND drop_at=OLD.drop_at AND claim_deadline=OLD.claim_deadline
    AND album_edition=OLD.album_edition AND price_cents=OLD.price_cents
    AND offer_quantity=OLD.offer_quantity AND entry_capacity=OLD.entry_capacity
    AND distribution_type=OLD.distribution_type;
  IF NOT FOUND THEN RAISE EXCEPTION 'ARENA_ROOM_RESCHEDULE_TERMS_CONFLICT'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.state='entry_open' AND OLD.state IS DISTINCT FROM NEW.state THEN
  IF OLD.state<>'reserved' OR NOT EXISTS (SELECT 1 FROM ajine_private.arena_reserved_room_terms t WHERE t.room_id=OLD.id
    AND t.price_cents=NEW.price_cents AND ((t.distribution_type='giveaway' AND t.price_cents=0)
     OR (t.distribution_type='purchase_offer' AND t.price_cents>0))) THEN
   RAISE EXCEPTION 'ARENA_ROOM_PRICE_NOT_READY';
  END IF;
 END IF;
 IF OLD.state<>'draft' AND (to_jsonb(NEW)-'state') IS DISTINCT FROM (to_jsonb(OLD)-'state') THEN
  RAISE EXCEPTION 'ARENA_ROOM_TERMS_SEALED';
 END IF;
 IF OLD.state='draft' AND (NEW.state IS DISTINCT FROM OLD.state OR NEW.reserved_pairs IS DISTINCT FROM OLD.reserved_pairs OR NEW.reservation_summary IS DISTINCT FROM OLD.reservation_summary)
 AND (current_setting('ajine.arena_room_reservation',true) IS DISTINCT FROM 'yes' OR NEW.state<>'reserved' OR NEW.reserved_pairs IS NULL) THEN
  RAISE EXCEPTION 'ARENA_ROOM_RESERVATION_AUTHORITY_REQUIRED';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_arena_room_reservation_terms ON public."Arena_Rooms";
CREATE TRIGGER guard_arena_room_reservation_terms BEFORE INSERT OR UPDATE ON public."Arena_Rooms"
 FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_arena_room_reservation_terms();
-- Directus field presentation, without changes to existing permissions.
INSERT INTO public.directus_fields(collection,field,interface,readonly,hidden,required,sort,note,options)
 SELECT 'Arena_Rooms',v.field,v.interface,v.readonly,false,false,v.sort,v.note,v.options::json
 FROM (VALUES
 ('entry_capacity','input',false,7,'Maximum free entrants. Independent of number of offers.',NULL),
 ('price_cents','input',false,8,'Giveaway = 0. For collector rooms, leave 0 until stock is reserved; set the price in cents before opening.',NULL),
 ('claim_deadline','datetime',false,9,'Deadline after the Drop.',NULL),
 ('micro_selection','select-dropdown',false,10,'Common only for giveaway; recognized numbers for collector offers.','{"choices":[{"text":"Common — next available","value":"common_sequential"},{"text":"Recognized rare — next available","value":"recognized_sequential"}]}'),
 ('macro_selection','select-dropdown',false,11,'Common only for giveaway. Collector offers can select rare tiers.','{"choices":[{"text":"Common","value":"common"},{"text":"Rare and above","value":"rare_and_above"},{"text":"Rare","value":"Rare"},{"text":"Medium Rare","value":"Medium Rare"},{"text":"Ultra Rare","value":"Ultra Rare"},{"text":"Legendary","value":"Legendary"},{"text":"Grail","value":"Grail"},{"text":"Ultra Grail","value":"Ultra Grail"},{"text":"Mega Grail","value":"Mega Grail"},{"text":"Ultimate","value":"Ultimate"}]}'),
 ('offer_lines','input-code',false,12,'Optional quantity rows as JSON array. Keys: quantity, microSelection, macroSelection. Sum must equal Offer Quantity. Leave empty for single selection.','{"language":"json"}'),
 ('reservation_summary','input-code',true,14,'Reservation totals and available inventory at the reservation timestamp (not live balances).','{"language":"json"}'),
 ('reservation_request','input-code',true,15,'Reservation action status: pending, running, succeeded or failed. Refresh the saved room to see the result.','{"language":"json"}'),
 ('reserved_pairs','input-code',true,13,'Original exact reserved Micro/Macro pairs. Historical receipt; subsequent claims/releases are journaled separately.','{"language":"json"}')
 ) AS v(field,interface,readonly,sort,note,options)
 WHERE NOT EXISTS(SELECT 1 FROM public.directus_fields f WHERE f.collection='Arena_Rooms' AND f.field=v.field);
UPDATE public.directus_fields SET readonly=true,note='Draft → reserved (stock deducted) → entry open → Drop → claims. Managed by room authority.'
 WHERE collection='Arena_Rooms' AND field='state';

CREATE INDEX IF NOT EXISTS arena_rooms_pending_reservation_idx ON public."Arena_Rooms" ((reservation_request->>'status')) WHERE reservation_request->>'status' IN ('pending','running');


UPDATE public.directus_fields SET note='Giveaway = 0. For collector rooms, leave 0 until stock is reserved; set the price in cents before opening.' WHERE collection='Arena_Rooms' AND field='price_cents';
