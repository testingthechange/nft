BEGIN;
CREATE TABLE ajine_private.macro_award_decisions (
 decision_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 registration_id text NOT NULL CHECK(length(btrim(registration_id)) BETWEEN 1 AND 200),
 album_id text NOT NULL,
 copy_number text NOT NULL,
 generator_source text NOT NULL CHECK(generator_source IN ('original_mystery','second_chance')),
 won boolean NOT NULL,
 rarity_tier text,
 original_decision_id uuid REFERENCES ajine_private.macro_award_decisions(decision_id),
 finalized_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(registration_id,generator_source),
 CHECK ((won AND rarity_tier IS NOT NULL AND rarity_tier IN ('Common','Uncommon','Rare','Medium Rare','Ultra Rare','Legendary','Grail','Ultra Grail','Mega Grail','Ultimate')) OR (NOT won AND rarity_tier IS NULL)),
 CHECK ((generator_source='original_mystery' AND original_decision_id IS NULL) OR (generator_source='second_chance' AND original_decision_id IS NOT NULL))
);
CREATE FUNCTION ajine_private.guard_macro_award_decision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'MACRO_AWARD_IMMUTABLE'; END IF;
 IF NEW.generator_source='second_chance' AND NOT EXISTS(
 SELECT 1 FROM ajine_private.macro_award_decisions d WHERE d.decision_id=NEW.original_decision_id AND d.registration_id=NEW.registration_id AND d.album_id=NEW.album_id AND d.copy_number=NEW.copy_number AND d.generator_source='original_mystery' AND NOT d.won
 ) THEN RAISE EXCEPTION 'ORIGINAL_LOSS_REQUIRED'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER guard_macro_award_decision BEFORE INSERT OR UPDATE OR DELETE ON ajine_private.macro_award_decisions FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_macro_award_decision();
CREATE TRIGGER guard_macro_award_truncate BEFORE TRUNCATE ON ajine_private.macro_award_decisions FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.guard_macro_award_decision();
REVOKE ALL ON ajine_private.macro_award_decisions FROM PUBLIC;
-- No generator write grants until authoritative draw engine is implemented.
COMMIT;
