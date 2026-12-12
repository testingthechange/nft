\set ON_ERROR_STOP on
-- Destructive setup. Run ONLY in this dedicated disposable database.
SELECT current_database() = 'ajine_macro_diluter_test' AS safe \gset
\if :safe
\else
\echo Refusing non-test database; nothing changed
\quit 1
\endif
\ir ../server/migrations/mystery_global_distribution_ledger.sql
\ir ../server/migrations/mystery_second_chance_allocation.sql
\ir ../server/migrations/macro_edition_budget.sql
\ir ../server/migrations/macro_diluter.sql

BEGIN;
DO $$
DECLARE src uuid:=gen_random_uuid(); dst uuid:=gen_random_uuid(); dst2 uuid:=gen_random_uuid();
        ultimate uuid:=gen_random_uuid(); n bigint; p bigint; s bigint;
BEGIN
 INSERT INTO ajine_private.mystery_release_supply(release_id,edition_code,rarity_tier,lifetime_max_supply)
 VALUES(src,'GLOBAL-MACRO-I','Uncommon',100000);
 INSERT INTO ajine_private.macro_dilution_transfers(request_id,edition_code,rarity_tier,source_release,target_release,quantity)
 VALUES('test-one','GLOBAL-MACRO-I','Uncommon',src,dst,10000);
 SELECT lifetime_max_supply INTO n FROM ajine_private.mystery_release_supply WHERE release_id=src;
 IF n<>90000 THEN RAISE EXCEPTION 'SOURCE_NOT_REDUCED'; END IF;
 SELECT lifetime_max_supply INTO n FROM ajine_private.mystery_release_supply WHERE release_id=dst;
 IF n<>10000 THEN RAISE EXCEPTION 'DESTINATION_NOT_INCREASED'; END IF;
 SELECT provisioned INTO p FROM ajine_private.macro_rarity_budget WHERE edition_code='GLOBAL-MACRO-I' AND rarity_tier='Uncommon';
 IF p<>100000 THEN RAISE EXCEPTION 'PROVISIONED_TOTAL_CHANGED'; END IF;
 SELECT sum(lifetime_max_supply) INTO s FROM ajine_private.mystery_release_supply WHERE rarity_tier='Uncommon';
 IF s<>100000 THEN RAISE EXCEPTION 'RARITY_SUM_CHANGED'; END IF;
 IF (SELECT sum(capacity) FROM ajine_private.macro_rarity_budget WHERE edition_code='GLOBAL-MACRO-I')<>40000000 THEN RAISE EXCEPTION 'GLOBAL_CAP_CHANGED'; END IF;
 IF (SELECT distribution_enabled FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I') THEN RAISE EXCEPTION 'EDITION_ACTIVATED'; END IF;
 IF (SELECT count(*) FROM ajine_private.macro_dilution_transfers)<>1 THEN RAISE EXCEPTION 'TRANSFER_AUDIT_MISSING'; END IF;
 BEGIN
  INSERT INTO ajine_private.macro_dilution_transfers(request_id,edition_code,rarity_tier,source_release,target_release,quantity)
  VALUES('test-one','GLOBAL-MACRO-I','Uncommon',src,dst2,1);
  RAISE EXCEPTION 'EXPECTED_DUPLICATE_REJECTION';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  INSERT INTO ajine_private.macro_dilution_transfers(request_id,edition_code,rarity_tier,source_release,target_release,quantity)
  VALUES('test-too-large','GLOBAL-MACRO-I','Uncommon',src,dst2,90000);
  RAISE EXCEPTION 'EXPECTED_CAP_REJECTION';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'INSUFFICIENT_TRANSFERABLE_SUPPLY' THEN RAISE; END IF;
 END;
 IF EXISTS(SELECT 1 FROM ajine_private.mystery_release_supply WHERE release_id=dst2) THEN RAISE EXCEPTION 'FAILED_TRANSFER_ADDED_SUPPLY'; END IF;
 BEGIN
  UPDATE ajine_private.mystery_release_supply SET lifetime_max_supply=80000 WHERE release_id=src;
  RAISE EXCEPTION 'EXPECTED_DIRECT_CAP_REJECTION';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'MACRO_CAPACITY_CHANGE_FORBIDDEN' THEN RAISE; END IF;
 END;
 BEGIN
  UPDATE ajine_private.macro_dilution_transfers SET quantity=2 WHERE request_id='test-one';
  RAISE EXCEPTION 'EXPECTED_AUDIT_IMMUTABILITY';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'DILUTION_HISTORY_IMMUTABLE' THEN RAISE; END IF;
 END;
 BEGIN
  DELETE FROM ajine_private.macro_dilution_transfers WHERE request_id='test-one';
  RAISE EXCEPTION 'EXPECTED_AUDIT_DELETE_REJECTION';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'DILUTION_HISTORY_IMMUTABLE' THEN RAISE; END IF;
 END;
 INSERT INTO ajine_private.mystery_release_supply(release_id,edition_code,rarity_tier,lifetime_max_supply)
 VALUES(ultimate,'GLOBAL-MACRO-I','Ultimate',1);
 BEGIN
  INSERT INTO ajine_private.macro_dilution_transfers(request_id,edition_code,rarity_tier,source_release,target_release,quantity)
  VALUES('test-ultimate','GLOBAL-MACRO-I','Ultimate',ultimate,dst2,1);
  RAISE EXCEPTION 'EXPECTED_ULTIMATE_PROTECTION';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;
\echo PASS basic dilution conservation, duplicate request protection, immutability, Ultimate protection
