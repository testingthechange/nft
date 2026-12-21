-- Run in one transaction, after arena_reserved_seats.sql. Historical entries keep slot 1.
DO $install$
DECLARE old_key name;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='ajine_private.arena_reserved_room_entries'::regclass
   AND attname='seat_number' AND attnotnull AND NOT attisdropped)
 THEN RAISE EXCEPTION 'ARENA_SEAT_SCHEMA_REQUIRED'; END IF;
 ALTER TABLE ajine_private.arena_reserved_room_entries ADD COLUMN IF NOT EXISTS owner_slot smallint NOT NULL DEFAULT 1;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='ajine_private.arena_reserved_room_entries'::regclass AND conname='arena_owner_slot_limit') THEN
  ALTER TABLE ajine_private.arena_reserved_room_entries ADD CONSTRAINT arena_owner_slot_limit
   CHECK(owner_slot=1 OR (room_id='f5f046fe-8903-4549-8930-ce1543032c37' AND owner_slot BETWEEN 2 AND 5));
 END IF;
 CREATE UNIQUE INDEX IF NOT EXISTS arena_owner_slot_unique ON ajine_private.arena_reserved_room_entries(room_id,owner_ref,owner_slot);
 SELECT conname INTO old_key FROM pg_constraint WHERE conrelid='ajine_private.arena_reserved_room_entries'::regclass
  AND contype='u' AND pg_get_constraintdef(oid)='UNIQUE (room_id, owner_ref)';
 IF old_key IS NOT NULL THEN
  EXECUTE format('ALTER TABLE ajine_private.arena_reserved_room_entries DROP CONSTRAINT %I',old_key);
 END IF;
END $install$;

-- Enforce the same private admission rule for any writer, including an older deployment.
CREATE OR REPLACE FUNCTION ajine_private.guard_project_give_member() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ajine_private.arena_reserved_room_entries e
  WHERE e.room_id='d8f4980f-b35d-45b3-8e0f-20a17ad03001' AND e.owner_ref=NEW.owner_ref)
 THEN RAISE EXCEPTION 'PRIVATE_TEST_ROOM'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS project_give_testers ON ajine_private.arena_reserved_room_entries;
CREATE TRIGGER project_give_testers BEFORE INSERT ON ajine_private.arena_reserved_room_entries
 FOR EACH ROW WHEN (NEW.room_id='f5f046fe-8903-4549-8930-ce1543032c37')
 EXECUTE FUNCTION ajine_private.guard_project_give_member();
