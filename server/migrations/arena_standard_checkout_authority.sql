-- Exact copy holds for Arena Standard only; no new stock pool.
CREATE TABLE IF NOT EXISTS ajine_private.arena_standard_checkout_holds (
 id uuid PRIMARY KEY,
 album_edition integer NOT NULL REFERENCES public."Edition_Micro"(id) ON DELETE RESTRICT,
 album_id text NOT NULL,
 manifest_id text NOT NULL,
 copy_number integer NOT NULL CHECK(copy_number>0),
 owner_ref text NOT NULL,
 price_cents integer NOT NULL CHECK(price_cents>0),
 stripe_session_id text UNIQUE,
 registration_id text UNIQUE,
 status text NOT NULL CHECK(status IN ('held','issued','released')),
 created_at timestamptz NOT NULL,
 terminal_at timestamptz,
 CHECK((status='held')=(terminal_at IS NULL)),
 CHECK((status='issued')=(registration_id IS NOT NULL)),
 CHECK(status='held' OR stripe_session_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS arena_standard_checkout_occupied_copy
 ON ajine_private.arena_standard_checkout_holds(album_edition,copy_number)
 WHERE status IN ('held','issued');
