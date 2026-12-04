BEGIN;
CREATE TABLE IF NOT EXISTS ajine_private.skin_lab_messages (
 id text PRIMARY KEY,
 bid_id uuid NOT NULL REFERENCES ajine_private.skin_lab_bids(id) ON DELETE CASCADE,
 recipient_id text NOT NULL,
 role text NOT NULL CHECK(role IN ('seller','buyer')),
 kind text NOT NULL,
 created_at timestamptz,
 read_at timestamptz
);
CREATE INDEX IF NOT EXISTS skin_lab_messages_recipient_idx ON ajine_private.skin_lab_messages(recipient_id,role,read_at);
CREATE OR REPLACE FUNCTION ajine_private.capture_skin_lab_message() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE seller text;
BEGIN
 SELECT seller_id INTO seller FROM ajine_private.skin_lab_listings WHERE id=NEW.listing_id;
 IF TG_OP='INSERT' THEN
  INSERT INTO ajine_private.skin_lab_messages VALUES ('offer-'||NEW.id,NEW.id,seller,'seller','offer',NEW.created_at,NULL) ON CONFLICT DO NOTHING;
  RETURN NEW;
 END IF;
 IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('accepted','declined','cancelled') THEN
  INSERT INTO ajine_private.skin_lab_messages VALUES ('response-'||NEW.status||'-'||NEW.id,NEW.id,NEW.buyer_id,'buyer',NEW.status,now(),NULL) ON CONFLICT DO NOTHING;
 END IF;
 IF NEW.buyer_ready_at IS NOT NULL AND OLD.buyer_ready_at IS NULL THEN
  INSERT INTO ajine_private.skin_lab_messages VALUES ('ready-'||NEW.id,NEW.id,seller,'seller','ready',NEW.buyer_ready_at,NULL) ON CONFLICT DO NOTHING;
 END IF;
 IF NEW.held_at IS NOT NULL AND OLD.held_at IS NULL THEN
  INSERT INTO ajine_private.skin_lab_messages VALUES ('held-'||NEW.id,NEW.id,NEW.buyer_id,'buyer','held',NEW.held_at,NULL) ON CONFLICT DO NOTHING;
 END IF;
 IF NEW.payment_sent_at IS NOT NULL AND OLD.payment_sent_at IS NULL THEN
  INSERT INTO ajine_private.skin_lab_messages VALUES ('payment-'||NEW.id,NEW.id,seller,'seller','payment_sent',NEW.payment_sent_at,NULL) ON CONFLICT DO NOTHING;
 END IF;
 IF NEW.released_at IS NOT NULL AND OLD.released_at IS NULL THEN
  INSERT INTO ajine_private.skin_lab_messages VALUES ('release-seller-'||NEW.id,NEW.id,seller,'seller','released',NEW.released_at,NULL),('release-buyer-'||NEW.id,NEW.id,NEW.buyer_id,'buyer','released',NEW.released_at,NULL) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS capture_skin_lab_message ON ajine_private.skin_lab_bids;
CREATE TRIGGER capture_skin_lab_message AFTER INSERT OR UPDATE ON ajine_private.skin_lab_bids FOR EACH ROW EXECUTE FUNCTION ajine_private.capture_skin_lab_message();
COMMIT;
