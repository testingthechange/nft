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
COMMIT;
