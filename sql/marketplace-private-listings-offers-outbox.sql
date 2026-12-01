-- Block Radius marketplace private persistence, schema only. No demo data.
-- Run only against the verified AJINE NFT Postgres database, after review.
BEGIN;
CREATE SCHEMA IF NOT EXISTS ajine_private;
CREATE TABLE IF NOT EXISTS ajine_private.marketplace_listings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 seller_account_id text NOT NULL CHECK(length(seller_account_id) BETWEEN 4 AND 256),
 chain_id bigint NOT NULL CHECK(chain_id>0),
 contract_address text NOT NULL CHECK(contract_address ~ '^0x[0-9a-fA-F]{40}$'),
 token_id numeric(78,0) NOT NULL CHECK(token_id>=0),
 slab_reference text NOT NULL CHECK(length(slab_reference) BETWEEN 1 AND 256),
 asked_date date NOT NULL,
 ask_cents bigint NOT NULL CHECK(ask_cents>0),
 fee_cents bigint NOT NULL CHECK(fee_cents>=0),
 buyer_total_cents bigint NOT NULL CHECK(buyer_total_cents=ask_cents+fee_cents),
 fee_rule_version text NOT NULL,
 owner_wallet text NOT NULL CHECK(owner_wallet ~ '^0x[0-9a-fA-F]{40}$'),
 status text NOT NULL DEFAULT 'pending_seller_confirmation'
  CHECK(status IN ('pending_seller_confirmation','pending_sales_review','active','rejected','withdrawn','sold')),
 ownership_checked_at timestamptz NOT NULL,
 seller_confirmed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS marketplace_one_open_listing_per_token
 ON ajine_private.marketplace_listings(chain_id,lower(contract_address),token_id)
 WHERE status IN ('pending_seller_confirmation','pending_sales_review','active');
CREATE INDEX IF NOT EXISTS marketplace_listings_owner_idx
 ON ajine_private.marketplace_listings(seller_account_id,created_at DESC);
CREATE TABLE IF NOT EXISTS ajine_private.marketplace_offers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL REFERENCES ajine_private.marketplace_listings(id),
 buyer_account_id text NOT NULL CHECK(length(buyer_account_id) BETWEEN 4 AND 256),
 bid_cents bigint NOT NULL CHECK(bid_cents>0),
 status text NOT NULL DEFAULT 'pending_seller_response'
  CHECK(status IN ('pending_seller_response','accepted','declined','withdrawn','expired')),
 created_at timestamptz NOT NULL DEFAULT now(),
 responded_at timestamptz,
 UNIQUE(id,listing_id)
);
CREATE INDEX IF NOT EXISTS marketplace_offers_listing_idx
 ON ajine_private.marketplace_offers(listing_id,created_at DESC);
CREATE TABLE IF NOT EXISTS ajine_private.marketplace_email_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 event_key text NOT NULL UNIQUE CHECK(length(event_key) BETWEEN 8 AND 128),
 event_type text NOT NULL CHECK(event_type IN ('seller_listing_confirmation','seller_new_offer','buyer_offer_response')),
 listing_id uuid NOT NULL REFERENCES ajine_private.marketplace_listings(id),
 offer_id uuid REFERENCES ajine_private.marketplace_offers(id),
 recipient_account_id text NOT NULL CHECK(length(recipient_account_id) BETWEEN 4 AND 256),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','provider_accepted','failed','cancelled')),
 provider_id text,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 last_error_code text,
 created_at timestamptz NOT NULL DEFAULT now(),
 delivered_to_provider_at timestamptz
);
CREATE INDEX IF NOT EXISTS marketplace_outbox_pending_idx
 ON ajine_private.marketplace_email_outbox(created_at) WHERE status IN ('pending','failed');
-- These tables contain private owner references and notification metadata.
-- Do not expose with public Directus permissions or a public API.
COMMIT;
