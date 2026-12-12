BEGIN;
ALTER TABLE ajine_private.mystery_distribution_ledger
 ADD COLUMN second_chance_id text UNIQUE,
 ADD COLUMN original_allocation_id uuid UNIQUE REFERENCES ajine_private.mystery_distribution_ledger(id),
 ADD CONSTRAINT mystery_second_chance_identity CHECK (
 (second_chance_id IS NULL AND original_allocation_id IS NULL)
 OR (second_chance_id IS NOT NULL AND second_chance_id ~ '^SC-[A-F0-9]{64}$' AND original_allocation_id IS NOT NULL AND channel='special'));
DROP INDEX ajine_private.mystery_active_album_copy_unique;
DROP INDEX ajine_private.mystery_active_registration_unique;
CREATE UNIQUE INDEX mystery_active_album_copy_unique ON ajine_private.mystery_distribution_ledger(album_id,copy_number) WHERE state <> 'cancelled' AND second_chance_id IS NULL;
CREATE UNIQUE INDEX mystery_active_registration_unique ON ajine_private.mystery_distribution_ledger(registration_id) WHERE state <> 'cancelled' AND second_chance_id IS NULL;
-- Explicit trusted Macro caller only. Caller must verify registered ID and loser eligibility.
-- Reservation consumes available supply; confirmation still requires verified mint evidence.
CREATE FUNCTION ajine_private.reserve_second_chance_mystery_card(p_second_chance_id text,p_original_id uuid,p_release_id uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE original ajine_private.mystery_distribution_ledger%ROWTYPE;
 prior ajine_private.mystery_distribution_ledger%ROWTYPE;
 tier text; new_id uuid;
BEGIN
 IF p_second_chance_id IS NULL OR p_second_chance_id !~ '^SC-[A-F0-9]{64}$' OR p_original_id IS NULL OR p_release_id IS NULL THEN RAISE EXCEPTION 'INVALID_SECOND_CHANCE_RESERVATION'; END IF;
 SELECT * INTO original FROM ajine_private.mystery_distribution_ledger WHERE id=p_original_id FOR UPDATE;
 IF NOT FOUND OR original.channel<>'normal' OR original.state<>'confirmed' OR original.second_chance_id IS NOT NULL THEN RAISE EXCEPTION 'ORIGINAL_CONFIRMED_CARD_REQUIRED'; END IF;
 SELECT * INTO prior FROM ajine_private.mystery_distribution_ledger WHERE second_chance_id=p_second_chance_id;
 IF FOUND THEN
 IF prior.original_allocation_id IS DISTINCT FROM p_original_id OR prior.release_id IS DISTINCT FROM p_release_id OR prior.state='cancelled' THEN RAISE EXCEPTION 'SECOND_CHANCE_ALLOCATION_CONFLICT'; END IF;
 RETURN prior.id;
 END IF;
 IF EXISTS(SELECT 1 FROM ajine_private.mystery_distribution_ledger WHERE original_allocation_id=p_original_id) THEN RAISE EXCEPTION 'ORIGINAL_ALREADY_ASSIGNED'; END IF;
 UPDATE ajine_private.mystery_release_supply SET reserved_count=reserved_count+1 WHERE release_id=p_release_id AND reserved_count<lifetime_max_supply-confirmed_count RETURNING rarity_tier INTO tier;
 IF NOT FOUND THEN RAISE EXCEPTION 'MYSTERY_RELEASE_SOLD_OUT_OR_MISSING'; END IF;
 INSERT INTO ajine_private.mystery_distribution_ledger(allocation_key,registration_id,album_id,copy_number,release_id,rarity_tier,channel,second_chance_id,original_allocation_id)
 VALUES('second-chance:'||p_second_chance_id,original.registration_id,original.album_id,original.copy_number,p_release_id,tier,'special',p_second_chance_id,p_original_id) RETURNING id INTO new_id;
 RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION ajine_private.reserve_second_chance_mystery_card(text,uuid,uuid) FROM PUBLIC;
COMMIT;
