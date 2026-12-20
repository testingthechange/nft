-- Reservation-based Drop: no stock pool, no generated cards, no edits to
-- historic Arena campaigns. Install only after the paired journal migration.
CREATE TABLE IF NOT EXISTS ajine_private.arena_reserved_room_terms (
 room_id uuid PRIMARY KEY REFERENCES public."Arena_Rooms"(id) ON DELETE RESTRICT,
 album_edition integer NOT NULL REFERENCES public."Edition_Micro"(id) ON DELETE RESTRICT,
 offer_quantity integer NOT NULL CHECK(offer_quantity>0),
 entry_capacity integer NOT NULL CHECK(entry_capacity>0),
 distribution_type text NOT NULL CHECK(distribution_type IN ('giveaway','purchase_offer')),
 price_cents integer NOT NULL CHECK((distribution_type='giveaway' AND price_cents=0) OR (distribution_type='purchase_offer' AND price_cents>=0)),
 drop_at timestamptz NOT NULL,
 claim_deadline timestamptz NOT NULL CHECK(claim_deadline>drop_at)
);
CREATE TABLE IF NOT EXISTS ajine_private.arena_reserved_room_entries (
 room_id uuid NOT NULL REFERENCES ajine_private.arena_reserved_room_terms(room_id) ON DELETE RESTRICT,
 id uuid NOT NULL,
 owner_ref text NOT NULL CHECK(owner_ref ~ '^user_[A-Za-z0-9]+$' AND length(owner_ref)<=128),
 entered_at timestamptz NOT NULL,
 PRIMARY KEY(room_id,id),
 UNIQUE(room_id,owner_ref)
);
CREATE TABLE IF NOT EXISTS ajine_private.arena_reserved_drop_runs (
 room_id uuid PRIMARY KEY REFERENCES ajine_private.arena_reserved_room_terms(room_id) ON DELETE RESTRICT,
 entrant_count integer NOT NULL CHECK(entrant_count>=0),
 offered_count integer NOT NULL CHECK(offered_count>0),
 winner_count integer NOT NULL CHECK(winner_count>=0 AND winner_count=LEAST(entrant_count,offered_count)),
 release_count integer NOT NULL CHECK(release_count=offered_count-winner_count),
 dropped_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS arena_paired_room_reservation_identity ON ajine_private.arena_paired_reservations(room_id,id);
CREATE TABLE IF NOT EXISTS ajine_private.arena_reserved_drop_awards (
 room_id uuid NOT NULL REFERENCES ajine_private.arena_reserved_drop_runs(room_id) ON DELETE RESTRICT,
 entry_id uuid NOT NULL,
 reservation_id uuid NOT NULL,
 position integer NOT NULL CHECK(position>0),
 PRIMARY KEY(room_id,entry_id),
 UNIQUE(reservation_id),
 UNIQUE(room_id,position),
 FOREIGN KEY(room_id,entry_id) REFERENCES ajine_private.arena_reserved_room_entries(room_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(room_id,reservation_id) REFERENCES ajine_private.arena_paired_reservations(room_id,id) ON DELETE RESTRICT
);
REVOKE ALL ON ajine_private.arena_reserved_room_terms,ajine_private.arena_reserved_room_entries,
 ajine_private.arena_reserved_drop_runs,ajine_private.arena_reserved_drop_awards FROM PUBLIC;
-- Entry admission must take the room lock, so it cannot race the Drop.
CREATE OR REPLACE FUNCTION ajine_private.guard_reserved_arena_entry() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE room_state text; deadline timestamptz; capacity integer;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'ARENA_DROP_ENTRY_IMMUTABLE'; END IF;
 SELECT r.state,t.drop_at,t.entry_capacity INTO room_state,deadline,capacity
 FROM public."Arena_Rooms" r JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=r.id
 WHERE r.id=NEW.room_id FOR UPDATE OF r;
 NEW.entered_at:=clock_timestamp();
 IF room_state IS DISTINCT FROM 'entry_open' OR NEW.entered_at>=deadline OR
 (SELECT count(*) FROM ajine_private.arena_reserved_room_entries WHERE room_id=NEW.room_id)>=capacity
 THEN RAISE EXCEPTION 'ARENA_DROP_ENTRY_CLOSED'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS arena_reserved_entry_guard ON ajine_private.arena_reserved_room_entries;
CREATE TRIGGER arena_reserved_entry_guard BEFORE INSERT OR UPDATE OR DELETE ON ajine_private.arena_reserved_room_entries
 FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_reserved_arena_entry();

