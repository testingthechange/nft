BEGIN;
CREATE TABLE IF NOT EXISTS ajine_private.skin_lab_listings (
 id uuid PRIMARY KEY, seller_id text NOT NULL, title text NOT NULL,
 ask_cents integer NOT NULL CHECK(ask_cents>0), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ajine_private.skin_lab_bids (
 id uuid PRIMARY KEY, listing_id uuid NOT NULL REFERENCES ajine_private.skin_lab_listings(id),
 buyer_id text NOT NULL, bid_cents integer NOT NULL CHECK(bid_cents>0),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ajine_private.skin_lab_mail (
 id text PRIMARY KEY, bid_id uuid NOT NULL REFERENCES ajine_private.skin_lab_bids(id),
 recipient_id text NOT NULL, kind text NOT NULL CHECK(kind IN ('offer','response')),
 accepted_at timestamptz
);
ALTER TABLE ajine_private.skin_lab_listings ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz;
ALTER TABLE ajine_private.skin_lab_bids ADD COLUMN IF NOT EXISTS contact_envelope text;
ALTER TABLE ajine_private.skin_lab_bids ADD COLUMN IF NOT EXISTS contact_consented_at timestamptz;
ALTER TABLE ajine_private.skin_lab_bids ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
ALTER TABLE ajine_private.skin_lab_bids DROP CONSTRAINT IF EXISTS skin_lab_bids_status_check;
ALTER TABLE ajine_private.skin_lab_bids ADD CONSTRAINT skin_lab_bids_status_check CHECK(status IN ('pending','accepted','declined','cancelled'));
ALTER TABLE ajine_private.skin_lab_mail DROP CONSTRAINT IF EXISTS skin_lab_mail_kind_check;
ALTER TABLE ajine_private.skin_lab_mail ADD CONSTRAINT skin_lab_mail_kind_check CHECK(kind IN ('offer','response','cancellation','transfer_buyer','transfer_seller'));
ALTER TABLE ajine_private.skin_lab_listings ADD COLUMN IF NOT EXISTS registration_id text;
ALTER TABLE ajine_private.skin_lab_listings ADD COLUMN IF NOT EXISTS album_id text;
ALTER TABLE ajine_private.skin_lab_listings ADD COLUMN IF NOT EXISTS copy_number text;
CREATE UNIQUE INDEX IF NOT EXISTS skin_lab_one_active_registration ON ajine_private.skin_lab_listings(registration_id) WHERE withdrawn_at IS NULL AND registration_id IS NOT NULL;
ALTER TABLE ajine_private.skin_lab_bids ADD COLUMN IF NOT EXISTS buyer_ready_at timestamptz;
ALTER TABLE ajine_private.skin_lab_bids ADD COLUMN IF NOT EXISTS held_at timestamptz;
ALTER TABLE ajine_private.skin_lab_bids ADD COLUMN IF NOT EXISTS payment_sent_at timestamptz;
ALTER TABLE ajine_private.skin_lab_bids ADD COLUMN IF NOT EXISTS payment_not_received_at timestamptz;
ALTER TABLE ajine_private.skin_lab_bids ADD COLUMN IF NOT EXISTS released_at timestamptz;
COMMIT;
