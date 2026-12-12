\set ON_ERROR_STOP on
-- Run only in a fresh disposable database.
SELECT current_database() = 'ajine_second_chance_test' AS safe \gset
\if :safe
\else
\echo Refusing non-test database
\quit 1
\endif
\ir ../server/migrations/mystery_global_distribution_ledger.sql
\ir ../server/migrations/mystery_second_chance_allocation.sql
BEGIN;
DO $$
DECLARE rel uuid := gen_random_uuid(); orig uuid; reward uuid; retry uuid; n bigint;
BEGIN
 INSERT INTO ajine_private.mystery_release_supply(release_id,rarity_tier,lifetime_max_supply) VALUES(rel,'Common',2);
 orig:=ajine_private.reserve_mystery_card('test-original','reg-1','album-1','copy-1',rel,'normal');
 PERFORM ajine_private.confirm_mystery_card('test-original','test-only-mint');
 reward:=ajine_private.reserve_second_chance_mystery_card('SC-'||repeat('A',64),orig,rel);
 retry:=ajine_private.reserve_second_chance_mystery_card('SC-'||repeat('A',64),orig,rel);
 IF reward<>retry OR reward=orig THEN RAISE EXCEPTION 'IDENTITY_FAILURE'; END IF;
 SELECT reserved_count+confirmed_count INTO n FROM ajine_private.mystery_release_supply WHERE release_id=rel;
 IF n<>2 THEN RAISE EXCEPTION 'SUPPLY_FAILURE'; END IF;
 BEGIN
  PERFORM ajine_private.reserve_second_chance_mystery_card('SC-'||repeat('B',64),orig,rel);
  RAISE EXCEPTION 'EXPECTED_REJECTION';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'ORIGINAL_ALREADY_ASSIGNED' THEN RAISE; END IF;
 END;
 PERFORM ajine_private.confirm_mystery_card('second-chance:SC-'||repeat('A',64),'test-only-reward-mint');
 SELECT confirmed_count INTO n FROM ajine_private.mystery_release_supply WHERE release_id=rel;
 IF n<>2 THEN RAISE EXCEPTION 'CONFIRMATION_FAILURE'; END IF;
 -- Increase test capacity to independently exercise original uniqueness.
 UPDATE ajine_private.mystery_release_supply SET lifetime_max_supply=3 WHERE release_id=rel;
 BEGIN
  PERFORM ajine_private.reserve_mystery_card('duplicate-original','reg-1','album-1','copy-1',rel,'normal');
  RAISE EXCEPTION 'EXPECTED_UNIQUE_VIOLATION';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 SELECT reserved_count+confirmed_count INTO n FROM ajine_private.mystery_release_supply WHERE release_id=rel;
 IF n<>2 THEN RAISE EXCEPTION 'FAILED_RESERVATION_CHANGED_SUPPLY'; END IF;
END $$;
ROLLBACK;
\echo PASS shared inventory, retry, confirmation and original uniqueness
