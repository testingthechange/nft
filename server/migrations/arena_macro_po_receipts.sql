-- One immutable, private staging receipt per frozen room. No customer
-- assignment and no distribution authority. Only the PO transaction writes.
CREATE TABLE IF NOT EXISTS ajine_private.arena_macro_po_receipts (
 purchase_order_id text PRIMARY KEY CHECK(purchase_order_id ~ '^arena-po-[a-f0-9]{64}$'),
 album_id text NOT NULL UNIQUE CHECK(album_id ~ '^ALBUM-BETA-share_[0-9]+$'),
 receipt jsonb NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 CHECK((receipt->>'schema') IS NOT DISTINCT FROM 'arena.macro-po-receipt.v1'),
 CHECK((receipt->>'purchaseOrderId') IS NOT DISTINCT FROM purchase_order_id),
 CHECK((receipt->>'albumId') IS NOT DISTINCT FROM album_id),
 CHECK((receipt->'distributionAuthorized') IS NOT DISTINCT FROM 'false'::jsonb),
 CHECK((receipt->'roomDispatched') IS NOT DISTINCT FROM 'false'::jsonb)
);
REVOKE ALL ON ajine_private.arena_macro_po_receipts FROM PUBLIC;
CREATE OR REPLACE FUNCTION ajine_private.guard_arena_macro_po_receipt() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' AND current_setting('ajine.arena_macro_po_receipt',true)='yes' THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'ARENA_MACRO_PO_RECEIPT_IMMUTABLE';
END $$;
REVOKE ALL ON FUNCTION ajine_private.guard_arena_macro_po_receipt() FROM PUBLIC;
DROP TRIGGER IF EXISTS arena_macro_po_receipt_locked ON ajine_private.arena_macro_po_receipts;
CREATE TRIGGER arena_macro_po_receipt_locked BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON ajine_private.arena_macro_po_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.guard_arena_macro_po_receipt();
