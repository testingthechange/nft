-- Durable one-checkout intent per original award; no inventory moves here.
CREATE TABLE IF NOT EXISTS ajine_private.arena_reserved_claim_checkout (
 reservation_id uuid PRIMARY KEY REFERENCES ajine_private.arena_reserved_drop_awards(reservation_id) ON DELETE RESTRICT,
 room_id uuid NOT NULL,
 owner_ref text NOT NULL CHECK(owner_ref ~ '^user_[A-Za-z0-9]+$'),
 album_id text NOT NULL,
 copy_number integer NOT NULL CHECK(copy_number>0),
 price_cents integer NOT NULL CHECK(price_cents>0),
 expires_at integer NOT NULL CHECK(expires_at>0),
 stripe_session_id text UNIQUE CHECK(stripe_session_id ~ '^cs_test_[A-Za-z0-9_]+$'),
 payment_intent text UNIQUE CHECK(payment_intent ~ '^pi_[A-Za-z0-9]+$'),
 registration_id text UNIQUE CHECK(registration_id ~ '^[1-9][0-9]*$'),
 issued_at timestamptz,
 CHECK((issued_at IS NULL AND registration_id IS NULL AND payment_intent IS NULL) OR
 (issued_at IS NOT NULL AND registration_id IS NOT NULL AND payment_intent IS NOT NULL AND stripe_session_id IS NOT NULL)),
 FOREIGN KEY(room_id,reservation_id) REFERENCES ajine_private.arena_paired_reservations(room_id,id) ON DELETE RESTRICT
);
REVOKE ALL ON ajine_private.arena_reserved_claim_checkout FROM PUBLIC;
