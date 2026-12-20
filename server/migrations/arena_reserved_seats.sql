-- Adds a persistent seat number to each existing Arena entry without touching awards,
-- ownership, inventory or room status. Execute inside one database transaction.
ALTER TABLE ajine_private.arena_reserved_room_entries ADD COLUMN IF NOT EXISTS seat_number integer;
-- The existing entry guard forbids updates; suspend it only under the transaction's
-- exclusive table lock while assigning seat numbers to historical entries.
ALTER TABLE ajine_private.arena_reserved_room_entries DISABLE TRIGGER arena_reserved_entry_guard;
WITH missing AS (
 SELECT room_id,id,row_number() OVER(PARTITION BY room_id ORDER BY entered_at,id) AS n
 FROM ajine_private.arena_reserved_room_entries WHERE seat_number IS NULL
), available AS (
 SELECT t.room_id,s.seat,row_number() OVER(PARTITION BY t.room_id ORDER BY s.seat) AS n
 FROM ajine_private.arena_reserved_room_terms t
 CROSS JOIN LATERAL generate_series(1,t.entry_capacity) AS s(seat)
 WHERE EXISTS(SELECT 1 FROM missing m WHERE m.room_id=t.room_id)
 AND NOT EXISTS(SELECT 1 FROM ajine_private.arena_reserved_room_entries e WHERE e.room_id=t.room_id AND e.seat_number=s.seat)
)
UPDATE ajine_private.arena_reserved_room_entries e SET seat_number=a.seat
FROM missing m JOIN available a ON a.room_id=m.room_id AND a.n=m.n
WHERE e.room_id=m.room_id AND e.id=m.id;
ALTER TABLE ajine_private.arena_reserved_room_entries ENABLE TRIGGER arena_reserved_entry_guard;
ALTER TABLE ajine_private.arena_reserved_room_entries ALTER COLUMN seat_number SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS arena_reserved_room_seat_unique ON ajine_private.arena_reserved_room_entries(room_id,seat_number);

-- Separate insert trigger leaves the original admission/immutability guard intact.
-- Old callers omitting a seat are assigned the first available seat.
CREATE OR REPLACE FUNCTION ajine_private.guard_reserved_arena_seat() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE capacity integer;
BEGIN
 SELECT t.entry_capacity INTO capacity
 FROM public."Arena_Rooms" r JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=r.id
 WHERE r.id=NEW.room_id FOR UPDATE OF r;
 IF NEW.seat_number IS NULL THEN
  SELECT s.seat INTO NEW.seat_number FROM generate_series(1,capacity) AS s(seat)
  WHERE NOT EXISTS(SELECT 1 FROM ajine_private.arena_reserved_room_entries e WHERE e.room_id=NEW.room_id AND e.seat_number=s.seat)
  ORDER BY s.seat LIMIT 1;
 END IF;
 IF NEW.seat_number IS NULL OR NEW.seat_number<1 OR NEW.seat_number>capacity OR capacity IS NULL THEN
  RAISE EXCEPTION 'INVALID_SEAT';
 END IF;
 IF EXISTS(SELECT 1 FROM ajine_private.arena_reserved_room_entries e WHERE e.room_id=NEW.room_id AND e.seat_number=NEW.seat_number) THEN
  RAISE EXCEPTION 'SEAT_TAKEN';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS arena_reserved_seat_guard ON ajine_private.arena_reserved_room_entries;
CREATE TRIGGER arena_reserved_seat_guard BEFORE INSERT ON ajine_private.arena_reserved_room_entries
 FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_reserved_arena_seat();
