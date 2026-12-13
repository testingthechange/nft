BEGIN;
CREATE TABLE ajine_private.macro_award_policies (
 generator_source text NOT NULL CHECK(generator_source IN ('original_mystery','second_chance')),
 version text NOT NULL CHECK(length(btrim(version))>0),
 enabled boolean NOT NULL DEFAULT false,
 win_basis_points integer NOT NULL CHECK(win_basis_points BETWEEN 0 AND 10000),
 rarity_weights jsonb NOT NULL CHECK(jsonb_typeof(rarity_weights)='array'),
 PRIMARY KEY(generator_source,version)
);
CREATE UNIQUE INDEX macro_one_enabled_policy ON ajine_private.macro_award_policies(generator_source) WHERE enabled;
ALTER TABLE ajine_private.macro_award_decisions ADD COLUMN policy_version text NOT NULL;
ALTER TABLE ajine_private.macro_award_decisions ADD FOREIGN KEY(generator_source,policy_version) REFERENCES ajine_private.macro_award_policies(generator_source,version);
REVOKE ALL ON ajine_private.macro_award_policies FROM PUBLIC;
-- No policies seeded, no runtime grants.
COMMIT;
