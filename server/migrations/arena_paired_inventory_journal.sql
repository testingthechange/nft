-- Additive event extension; preserve existing opening and print entries.
-- Apply only with all consumers deployed and no legacy Arena rooms running.
ALTER TABLE ajine_private.collection1_inventory_journal
 DROP CONSTRAINT collection1_inventory_journal_account_code_check,
 DROP CONSTRAINT collection1_inventory_journal_event_type_check,
 DROP CONSTRAINT collection1_journal_event_shape,
 ADD CONSTRAINT collection1_inventory_journal_account_code_check CHECK(account_code IN ('INVENTORY_ASSET','OPENING_INVENTORY_EQUITY','PRINTED_CARDS','RESERVED_CARDS')),
 ADD CONSTRAINT collection1_inventory_journal_event_type_check CHECK(event_type IN ('OPENING_BALANCE','PRINT_CONFIRMED','ARENA_ROOM_RESERVED','ARENA_ROOM_RELEASED','ARENA_ROOM_CLAIM_TRANSFER')),
 ADD CONSTRAINT collection1_journal_event_shape CHECK(
 (event_type='OPENING_BALANCE' AND card_serial_id IS NULL AND first_serial IS NOT NULL AND last_serial IS NOT NULL AND debit_units+credit_units>0)
 OR (event_type='PRINT_CONFIRMED' AND first_serial IS NULL AND last_serial IS NULL AND
 ((account_code='PRINTED_CARDS' AND card_serial_id IS NULL AND debit_units=1 AND credit_units=0)
 OR (account_code='INVENTORY_ASSET' AND card_serial_id IS NOT NULL AND debit_units=0 AND credit_units=1)))
 OR (event_type='ARENA_ROOM_RESERVED' AND first_serial IS NULL AND last_serial IS NULL AND
 ((account_code='RESERVED_CARDS' AND card_serial_id IS NULL AND debit_units=1 AND credit_units=0)
 OR (account_code='INVENTORY_ASSET' AND card_serial_id IS NOT NULL AND debit_units=0 AND credit_units=1)))
 OR (event_type IN ('ARENA_ROOM_RELEASED','ARENA_ROOM_CLAIM_TRANSFER') AND first_serial IS NULL AND last_serial IS NULL AND
 ((account_code='RESERVED_CARDS' AND card_serial_id IS NULL AND debit_units=0 AND credit_units=1)
 OR (account_code='INVENTORY_ASSET' AND card_serial_id IS NOT NULL AND debit_units=1 AND credit_units=0))));
CREATE INDEX IF NOT EXISTS collection1_arena_serial_events_idx
 ON ajine_private.collection1_inventory_journal(card_serial_id,event_key) WHERE event_type IN ('ARENA_ROOM_RESERVED','ARENA_ROOM_RELEASED','ARENA_ROOM_CLAIM_TRANSFER');
-- Paired unit identity and current state. The journals remain the accounting
-- authority; this is a lockable reservation index, not a second stock pool.
CREATE TABLE ajine_private.arena_paired_reservations (
 id uuid PRIMARY KEY,
 room_id uuid NOT NULL REFERENCES public."Arena_Rooms"(id) ON DELETE RESTRICT,
 album_edition integer NOT NULL REFERENCES public."Edition_Micro"(id) ON DELETE RESTRICT,
 copy_number integer NOT NULL CHECK(copy_number>0),
 root_serial text NOT NULL,
 release_code text NOT NULL,
 character_code text NOT NULL,
 rarity_tier text NOT NULL,
 state text NOT NULL CHECK(state IN ('reserved','issued','released')),
 created_at timestamptz NOT NULL,
 terminal_at timestamptz,
 CHECK((state='reserved')=(terminal_at IS NULL))
);
CREATE UNIQUE INDEX arena_paired_micro_occupied ON ajine_private.arena_paired_reservations(album_edition,copy_number) WHERE state IN ('reserved','issued');
CREATE UNIQUE INDEX arena_paired_macro_occupied ON ajine_private.arena_paired_reservations(root_serial) WHERE state IN ('reserved','issued');
-- A legacy print writer must not be able to consume an active room serial.
CREATE FUNCTION ajine_private.guard_arena_reserved_macro_print() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.event_type='PRINT_CONFIRMED' AND NEW.card_serial_id IS NOT NULL THEN
   PERFORM pg_advisory_xact_lock(hashtext('collection1-macro-print'));
   IF EXISTS(SELECT 1 FROM ajine_private.arena_paired_reservations WHERE root_serial=NEW.card_serial_id AND state='reserved') THEN
     RAISE EXCEPTION 'MACRO_SERIAL_RESERVED_FOR_ARENA';
   END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_arena_reserved_macro_print BEFORE INSERT ON ajine_private.collection1_inventory_journal
 FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_arena_reserved_macro_print();
-- Do not allow dilution to replace a card while its physical root is reserved.
CREATE FUNCTION ajine_private.guard_arena_reserved_dilution() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('collection1-macro-print'));
 IF EXISTS(SELECT 1 FROM ajine_private.arena_paired_reservations WHERE root_serial=CASE WHEN TG_OP='DELETE' THEN OLD.source_serial ELSE NEW.source_serial END AND state='reserved') THEN
   RAISE EXCEPTION 'MACRO_SERIAL_RESERVED_FOR_ARENA';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_arena_reserved_dilution BEFORE INSERT OR UPDATE OR DELETE ON public."Dilution_Serial_Log"
 FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_arena_reserved_dilution();
