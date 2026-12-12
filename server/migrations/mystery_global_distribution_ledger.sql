-- Stage 5B: isolated Mystery Card supply and confirmed-distribution ledger.
-- One-shot migration. No triggers or code paths into live minting.
-- Supply must be provisioned separately after reconciling Master Releases.
BEGIN;
CREATE SCHEMA IF NOT EXISTS ajine_private;

CREATE TABLE ajine_private.mystery_release_supply (
  release_id uuid PRIMARY KEY,
  rarity_tier text NOT NULL CHECK (length(btrim(rarity_tier)) > 0),
  lifetime_max_supply bigint NOT NULL CHECK (lifetime_max_supply > 0),
  reserved_count bigint NOT NULL DEFAULT 0 CHECK (reserved_count >= 0),
  confirmed_count bigint NOT NULL DEFAULT 0 CHECK (confirmed_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mystery_supply_within_limit
    CHECK (reserved_count + confirmed_count <= lifetime_max_supply)
);

CREATE TABLE ajine_private.mystery_distribution_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  allocation_key text NOT NULL UNIQUE CHECK (length(btrim(allocation_key)) > 0),
  registration_id text NOT NULL CHECK (length(btrim(registration_id)) > 0),
  album_id text NOT NULL CHECK (length(btrim(album_id)) > 0),
  copy_number text NOT NULL CHECK (length(btrim(copy_number)) > 0),
  release_id uuid NOT NULL REFERENCES ajine_private.mystery_release_supply(release_id),
  rarity_tier text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('normal', 'special')),
  state text NOT NULL DEFAULT 'reserved'
    CHECK (state IN ('reserved', 'confirmed', 'cancelled')),
  mint_evidence_ref text UNIQUE,
  reserved_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  CONSTRAINT mystery_distribution_state_consistent CHECK (
    (state = 'reserved' AND mint_evidence_ref IS NULL AND confirmed_at IS NULL AND cancelled_at IS NULL)
    OR (state = 'confirmed' AND length(btrim(mint_evidence_ref)) > 0 AND confirmed_at IS NOT NULL AND cancelled_at IS NULL)
    OR (state = 'cancelled' AND mint_evidence_ref IS NULL AND confirmed_at IS NULL AND cancelled_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX mystery_active_album_copy_unique
  ON ajine_private.mystery_distribution_ledger(album_id, copy_number)
  WHERE state <> 'cancelled';
CREATE UNIQUE INDEX mystery_active_registration_unique
  ON ajine_private.mystery_distribution_ledger(registration_id)
  WHERE state <> 'cancelled';
CREATE INDEX mystery_confirmed_channel_tier
  ON ajine_private.mystery_distribution_ledger(channel, rarity_tier)
  WHERE state = 'confirmed';

-- All three mutations must be invoked inside the caller's transaction.
-- Database conditional UPDATE and uniqueness prevent parallel over-reservation.
CREATE FUNCTION ajine_private.reserve_mystery_card(
  p_allocation_key text, p_registration_id text, p_album_id text,
  p_copy_number text, p_release_id uuid, p_channel text
) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE prior ajine_private.mystery_distribution_ledger%ROWTYPE;
        tier text;
        new_id uuid;
BEGIN
  IF nullif(btrim(p_allocation_key),'') IS NULL
    OR nullif(btrim(p_registration_id),'') IS NULL
    OR nullif(btrim(p_album_id),'') IS NULL
    OR nullif(btrim(p_copy_number),'') IS NULL
    OR p_release_id IS NULL
    OR p_channel IS NULL OR p_channel NOT IN ('normal','special')
  THEN RAISE EXCEPTION 'INVALID_MYSTERY_RESERVATION'; END IF;

  SELECT * INTO prior FROM ajine_private.mystery_distribution_ledger
    WHERE allocation_key = p_allocation_key;
  IF FOUND THEN
    IF prior.state = 'cancelled' THEN RAISE EXCEPTION 'MYSTERY_ALLOCATION_CANCELLED'; END IF;
    IF prior.registration_id IS DISTINCT FROM p_registration_id
      OR prior.album_id IS DISTINCT FROM p_album_id
      OR prior.copy_number IS DISTINCT FROM p_copy_number
      OR prior.release_id IS DISTINCT FROM p_release_id
      OR prior.channel IS DISTINCT FROM p_channel
    THEN RAISE EXCEPTION 'MYSTERY_ALLOCATION_KEY_CONFLICT'; END IF;
    RETURN prior.id;
  END IF;

  UPDATE ajine_private.mystery_release_supply
    SET reserved_count = reserved_count + 1
    WHERE release_id = p_release_id
      AND reserved_count < lifetime_max_supply - confirmed_count
    RETURNING rarity_tier INTO tier;
  IF NOT FOUND THEN RAISE EXCEPTION 'MYSTERY_RELEASE_SOLD_OUT_OR_MISSING'; END IF;

  INSERT INTO ajine_private.mystery_distribution_ledger(
    allocation_key, registration_id, album_id, copy_number,
    release_id, rarity_tier, channel
  ) VALUES (
    p_allocation_key, p_registration_id, p_album_id, p_copy_number,
    p_release_id, tier, p_channel
  ) RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;

-- The caller must verify mint confirmation independently before invoking.
-- A string provided to this function is NOT by itself blockchain proof.
CREATE FUNCTION ajine_private.confirm_mystery_card(
  p_allocation_key text, p_verified_mint_evidence_ref text
) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE prior ajine_private.mystery_distribution_ledger%ROWTYPE;
BEGIN
  IF nullif(btrim(p_verified_mint_evidence_ref),'') IS NULL
    THEN RAISE EXCEPTION 'MINT_EVIDENCE_REQUIRED'; END IF;
  SELECT * INTO prior FROM ajine_private.mystery_distribution_ledger
    WHERE allocation_key = p_allocation_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MYSTERY_ALLOCATION_NOT_FOUND'; END IF;
  IF prior.state = 'confirmed' THEN
    IF prior.mint_evidence_ref IS DISTINCT FROM p_verified_mint_evidence_ref
      THEN RAISE EXCEPTION 'MYSTERY_CONFIRMATION_CONFLICT'; END IF;
    RETURN prior.id;
  END IF;
  IF prior.state <> 'reserved' THEN RAISE EXCEPTION 'MYSTERY_ALLOCATION_NOT_RESERVED'; END IF;

  UPDATE ajine_private.mystery_release_supply
    SET reserved_count = reserved_count - 1,
        confirmed_count = confirmed_count + 1
    WHERE release_id = prior.release_id AND reserved_count > 0;
  IF NOT FOUND THEN RAISE EXCEPTION 'MYSTERY_SUPPLY_RECONCILIATION_REQUIRED'; END IF;
  UPDATE ajine_private.mystery_distribution_ledger
    SET state = 'confirmed', mint_evidence_ref = p_verified_mint_evidence_ref,
        confirmed_at = now()
    WHERE id = prior.id;
  RETURN prior.id;
END;
$$;

-- Cancellation is authorized ONLY after proving mint did not take place.
CREATE FUNCTION ajine_private.cancel_mystery_card(
  p_allocation_key text
) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE prior ajine_private.mystery_distribution_ledger%ROWTYPE;
BEGIN
  SELECT * INTO prior FROM ajine_private.mystery_distribution_ledger
    WHERE allocation_key = p_allocation_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'MYSTERY_ALLOCATION_NOT_FOUND'; END IF;
  IF prior.state = 'confirmed' THEN RAISE EXCEPTION 'MYSTERY_CONFIRMED_CANNOT_CANCEL'; END IF;
  IF prior.state = 'cancelled' THEN RETURN prior.id; END IF;

  UPDATE ajine_private.mystery_release_supply
    SET reserved_count = reserved_count - 1
    WHERE release_id = prior.release_id AND reserved_count > 0;
  IF NOT FOUND THEN RAISE EXCEPTION 'MYSTERY_SUPPLY_RECONCILIATION_REQUIRED'; END IF;
  UPDATE ajine_private.mystery_distribution_ledger
    SET state = 'cancelled', cancelled_at = now()
    WHERE id = prior.id;
  RETURN prior.id;
END;
$$;

-- A special release affects the adjuster ONLY when confirmed, not when reserved.
CREATE VIEW ajine_private.mystery_confirmed_distribution_counts AS
  SELECT channel, rarity_tier, count(*)::bigint AS distributed
  FROM ajine_private.mystery_distribution_ledger
  WHERE state = 'confirmed'
  GROUP BY channel, rarity_tier;

REVOKE ALL ON ajine_private.mystery_release_supply FROM PUBLIC;
REVOKE ALL ON ajine_private.mystery_distribution_ledger FROM PUBLIC;
REVOKE ALL ON ajine_private.mystery_confirmed_distribution_counts FROM PUBLIC;
REVOKE ALL ON FUNCTION ajine_private.reserve_mystery_card(text,text,text,text,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ajine_private.confirm_mystery_card(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION ajine_private.cancel_mystery_card(text) FROM PUBLIC;
COMMIT;
