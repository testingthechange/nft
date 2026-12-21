-- Separate receipt for zero-cost Stripe completion. A free Checkout has no PaymentIntent.
CREATE TABLE IF NOT EXISTS ajine_private.arena_reserved_giveaway_checkout (
 reservation_id uuid PRIMARY KEY REFERENCES ajine_private.arena_reserved_drop_awards(reservation_id) ON DELETE RESTRICT,
 room_id uuid NOT NULL,
 owner_ref text NOT NULL CHECK(owner_ref ~ '^user_[A-Za-z0-9]+$'),
 album_id text NOT NULL,
 copy_number integer NOT NULL CHECK(copy_number>0),
 price_cents integer NOT NULL DEFAULT 0 CHECK(price_cents=0),
 expires_at integer NOT NULL CHECK(expires_at>0),
 stripe_session_id text UNIQUE CHECK(stripe_session_id ~ '^cs_test_[A-Za-z0-9_]+$'),
 verified_at timestamptz,
 registration_id text UNIQUE CHECK(registration_id ~ '^[1-9][0-9]*$'),
 issued_at timestamptz,
 CHECK(verified_at IS NULL OR stripe_session_id IS NOT NULL),
 CHECK((issued_at IS NULL AND registration_id IS NULL) OR (issued_at IS NOT NULL AND registration_id IS NOT NULL AND verified_at IS NOT NULL)),
 FOREIGN KEY(room_id,reservation_id) REFERENCES ajine_private.arena_paired_reservations(room_id,id) ON DELETE RESTRICT
);
REVOKE ALL ON ajine_private.arena_reserved_giveaway_checkout FROM PUBLIC;
