-- Complete private room staging: one Micro reservation for every assembled
-- copy, bound to the existing immutable Macro PO. Not a dispatch authority.
CREATE TABLE IF NOT EXISTS ajine_private.arena_room_entrance_receipts(
 purchase_order_id text PRIMARY KEY REFERENCES ajine_private.arena_macro_po_receipts(purchase_order_id) ON DELETE RESTRICT,
 album_id text NOT NULL UNIQUE CHECK(album_id ~ '^ALBUM-BETA-share_[0-9]+$'),
 receipt jsonb NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 CHECK((receipt->>'schema') IS NOT DISTINCT FROM 'arena.room-entrance.v1'),
 CHECK((receipt->>'purchaseOrderId') IS NOT DISTINCT FROM purchase_order_id),
 CHECK((receipt->>'albumId') IS NOT DISTINCT FROM album_id),
 CHECK((receipt->'roomReady') IS NOT DISTINCT FROM 'true'::jsonb),
 CHECK((receipt->'microReserved') IS NOT DISTINCT FROM 'true'::jsonb),
 CHECK((receipt->'distributionAuthorized') IS NOT DISTINCT FROM 'false'::jsonb),
 CHECK((receipt->'customerAssigned') IS NOT DISTINCT FROM 'false'::jsonb)
);
REVOKE ALL ON ajine_private.arena_room_entrance_receipts FROM PUBLIC;
CREATE OR REPLACE FUNCTION ajine_private.guard_arena_room_entrance_receipt() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' AND current_setting('ajine.arena_room_entrance_receipt',true)='yes' THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'ARENA_ROOM_ENTRANCE_RECEIPT_IMMUTABLE';
END $$;
REVOKE ALL ON FUNCTION ajine_private.guard_arena_room_entrance_receipt() FROM PUBLIC;
DROP TRIGGER IF EXISTS arena_room_entrance_receipt_locked ON ajine_private.arena_room_entrance_receipts;
CREATE TRIGGER arena_room_entrance_receipt_locked BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ajine_private.arena_room_entrance_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.guard_arena_room_entrance_receipt();
