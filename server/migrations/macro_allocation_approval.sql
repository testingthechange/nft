BEGIN;
CREATE TABLE ajine_private.macro_allocation_approvals (
 event_id uuid PRIMARY KEY,
 source_release uuid NOT NULL REFERENCES ajine_private.macro_root_release_identity(release_id),
 collection_code text NOT NULL,
 quantity bigint NOT NULL CHECK(quantity>0),
 releases jsonb NOT NULL CHECK(jsonb_typeof(releases)='array'),
 blueprint_digest text NOT NULL CHECK(blueprint_digest ~ '^[0-9a-f]{64}$'),
 approved_by text NOT NULL DEFAULT current_user,
 approved_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION ajine_private.require_macro_batch_approval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ajine_private.macro_allocation_approvals a
 WHERE a.event_id=NEW.event_id AND a.source_release=NEW.source_release
 AND a.collection_code=NEW.collection_code AND a.quantity=NEW.quantity
 AND a.releases=NEW.releases) THEN
 RAISE EXCEPTION 'MACRO_BATCH_NOT_APPROVED';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_macro_batch_approval BEFORE INSERT ON ajine_private.macro_dilution_batches FOR EACH ROW EXECUTE FUNCTION ajine_private.require_macro_batch_approval();
CREATE TRIGGER immutable_macro_approval BEFORE UPDATE OR DELETE ON ajine_private.macro_allocation_approvals FOR EACH ROW EXECUTE FUNCTION ajine_private.reject_dilution_batch_change();
CREATE FUNCTION ajine_private.require_approved_batch_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (
 SELECT 1 FROM ajine_private.macro_dilution_batches b
 JOIN ajine_private.macro_allocation_approvals a USING(event_id)
 CROSS JOIN LATERAL jsonb_to_recordset(b.releases) AS r(release_id uuid,quantity bigint)
 WHERE NEW.request_id=b.event_id::text||':'||r.release_id::text
 AND NEW.source_release=b.source_release AND NEW.target_release=r.release_id
 AND NEW.quantity=r.quantity
 ) THEN RAISE EXCEPTION 'MACRO_TRANSFER_NOT_APPROVED'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_approved_batch_transfer BEFORE INSERT ON ajine_private.macro_dilution_transfers FOR EACH ROW EXECUTE FUNCTION ajine_private.require_approved_batch_transfer();
REVOKE ALL ON ajine_private.macro_allocation_approvals FROM PUBLIC;
REVOKE ALL ON FUNCTION ajine_private.require_macro_batch_approval(),ajine_private.require_approved_batch_transfer() FROM PUBLIC;
COMMIT;
