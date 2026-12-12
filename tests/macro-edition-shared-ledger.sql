\set ON_ERROR_STOP on
-- Destructive setup: ONLY run against a fresh disposable database with this exact name.
SELECT current_database() = 'ajine_macro_edition_test' AS safe \gset
\if :safe
\else
\echo Refusing non-test database; nothing changed
\quit 1
\endif
\ir ../server/migrations/mystery_global_distribution_ledger.sql
\ir ../server/migrations/mystery_second_chance_allocation.sql
\ir ../server/migrations/macro_edition_budget.sql
BEGIN;
DO $$
DECLARE original uuid; reward uuid; rel uuid:=gen_random_uuid(); another uuid:=gen_random_uuid(); x bigint;
BEGIN
 IF (SELECT sum(capacity) FROM ajine_private.macro_rarity_budget WHERE edition_code='GLOBAL-MACRO-I')<>40000000 THEN RAISE EXCEPTION 'BUDGET_TOTAL_WRONG'; END IF;
 IF (SELECT capacity FROM ajine_private.macro_rarity_budget WHERE rarity_tier='Medium Rare')<>100000 THEN RAISE EXCEPTION 'MEDIUM_RARE_WRONG'; END IF;
 IF (SELECT capacity FROM ajine_private.macro_rarity_budget WHERE rarity_tier='Rare')<>400000 THEN RAISE EXCEPTION 'RARE_WRONG'; END IF;
 INSERT INTO ajine_private.mystery_release_supply(release_id,edition_code,rarity_tier,lifetime_max_supply)
 VALUES(rel,'GLOBAL-MACRO-I','Ultimate',1);
 BEGIN
  INSERT INTO ajine_private.mystery_release_supply(release_id,edition_code,rarity_tier,lifetime_max_supply)
  VALUES(another,'GLOBAL-MACRO-I','Ultimate',1);
  RAISE EXCEPTION 'EXPECTED_CAP_REJECTION';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'MACRO_RARITY_CAP_EXCEEDED' THEN RAISE; END IF;
 END;
 -- Disabled edition rejects reservations, not provisioning.
 BEGIN
  PERFORM ajine_private.reserve_mystery_card('original-ultimate','registration-1','album-1','copy-1',rel,'normal');
  RAISE EXCEPTION 'EXPECTED_DISABLED_REJECTION';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'MACRO_EDITION_NOT_ACTIVE' THEN RAISE; END IF;
 END;
 SELECT reserved_count+confirmed_count INTO x FROM ajine_private.mystery_release_supply WHERE release_id=rel;
 IF x<>0 THEN RAISE EXCEPTION 'DISABLED_RESERVATION_CHANGED_SUPPLY'; END IF;
 -- Activation is test-transaction-only; production remains disabled.
 UPDATE ajine_private.macro_edition_budget SET distribution_enabled=true WHERE edition_code='GLOBAL-MACRO-I';
 original:=ajine_private.reserve_mystery_card('original-ultimate','registration-1','album-1','copy-1',rel,'normal');
 IF original IS NULL THEN RAISE EXCEPTION 'ORIGINAL_NOT_RESERVED'; END IF;
 PERFORM ajine_private.confirm_mystery_card('original-ultimate','test-mint-evidence-original');
 BEGIN
  PERFORM ajine_private.reserve_mystery_card('extra-ultimate','registration-2','album-2','copy-2',rel,'normal');
  RAISE EXCEPTION 'EXPECTED_SOLD_OUT';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'MYSTERY_RELEASE_SOLD_OUT_OR_MISSING' THEN RAISE; END IF;
 END;
 INSERT INTO ajine_private.mystery_release_supply(release_id,edition_code,rarity_tier,lifetime_max_supply)
 VALUES(another,'GLOBAL-MACRO-I','Common',1);
 reward:=ajine_private.reserve_second_chance_mystery_card('SC-'||repeat('A',64),original,another);
 IF reward IS NULL OR reward=original THEN RAISE EXCEPTION 'REWARD_NOT_RESERVED'; END IF;
 IF reward<>ajine_private.reserve_second_chance_mystery_card('SC-'||repeat('A',64),original,another) THEN RAISE EXCEPTION 'REWARD_RETRY_MISMATCH'; END IF;
 PERFORM ajine_private.confirm_mystery_card('second-chance:SC-'||repeat('A',64),'test-mint-evidence-reward');
 SELECT distributed INTO x FROM ajine_private.macro_inventory_status WHERE edition_code='GLOBAL-MACRO-I' AND rarity_tier='Common';
 IF x<>1 THEN RAISE EXCEPTION 'SECOND_CHANCE_NOT_COUNTED'; END IF;
 SELECT distributed INTO x FROM ajine_private.macro_inventory_status WHERE edition_code='GLOBAL-MACRO-I' AND rarity_tier='Ultimate';
 IF x<>1 THEN RAISE EXCEPTION 'ORIGINAL_NOT_COUNTED'; END IF;
 SELECT sum(capacity) INTO x FROM ajine_private.macro_inventory_status WHERE edition_code='GLOBAL-MACRO-I';
 IF x<>40000000 THEN RAISE EXCEPTION 'EDITION_CAP_CHANGED'; END IF;
END $$;
ROLLBACK;
\echo PASS edition rarity caps, disabled reservation, original + Second Chance shared accounting
