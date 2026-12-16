-- Directus report caches only. Official journal and ledger remain the source of truth.
CREATE TABLE IF NOT EXISTS public."Macro_Journal" (
 id varchar(255) PRIMARY KEY,
 transaction_id uuid NOT NULL,
 accounting_scope text NOT NULL,
 event_type text NOT NULL,
 account_code text NOT NULL,
 collection_code text NOT NULL,
 release_ref text NOT NULL,
 character_code text NOT NULL,
 rarity_tier text NOT NULL,
 debit_units bigint NOT NULL CHECK(debit_units>=0),
 credit_units bigint NOT NULL CHECK(credit_units>=0),
 source_reference text NOT NULL,
 occurred_at timestamptz NOT NULL,
 refreshed_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public."Macro_Ledger" (
 id varchar(255) PRIMARY KEY,
 accounting_scope text NOT NULL,
 account_code text NOT NULL,
 collection_code text NOT NULL,
 release_ref text NOT NULL,
 rarity_tier text NOT NULL,
 debit_units bigint NOT NULL,
 credit_units bigint NOT NULL,
 net_units bigint NOT NULL,
 refreshed_at timestamptz NOT NULL
);

CREATE OR REPLACE FUNCTION ajine_private.guard_macro_directus_report() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF current_setting('ajine.macro_report_refresh',true) IS DISTINCT FROM 'yes' THEN
  RAISE EXCEPTION 'MACRO_REPORT_READ_ONLY';
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION ajine_private.guard_macro_directus_report() FROM PUBLIC;

DROP TRIGGER IF EXISTS macro_journal_read_only ON public."Macro_Journal";
CREATE TRIGGER macro_journal_read_only BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE
 ON public."Macro_Journal" FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.guard_macro_directus_report();
DROP TRIGGER IF EXISTS macro_ledger_read_only ON public."Macro_Ledger";
CREATE TRIGGER macro_ledger_read_only BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE
 ON public."Macro_Ledger" FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.guard_macro_directus_report();

REVOKE ALL ON public."Macro_Journal",public."Macro_Ledger" FROM PUBLIC;

INSERT INTO public.directus_collections(collection,icon,note,hidden,singleton)
VALUES ('Macro_Journal','receipt_long','AJINE Macro report snapshot: official journal; read only. Refresh with install-macro-directus-reports.',false,false),
 ('Macro_Ledger','account_balance','AJINE Macro report snapshot: official ledger; read only. Refresh with install-macro-directus-reports.',false,false)
ON CONFLICT(collection) DO NOTHING;

INSERT INTO public.directus_fields(collection,field,interface,readonly,hidden,required,sort)
SELECT c.table_name,c.column_name,
 CASE WHEN c.column_name='id' THEN NULL WHEN c.data_type LIKE 'timestamp%' THEN 'datetime' ELSE 'input' END,
 true,c.column_name='id',false,c.ordinal_position
FROM information_schema.columns c
WHERE c.table_schema='public' AND c.table_name IN ('Macro_Journal','Macro_Ledger')
AND NOT EXISTS(SELECT 1 FROM public.directus_fields f WHERE f.collection=c.table_name AND f.field=c.column_name);

SELECT set_config('ajine.macro_report_refresh','yes',true);
DELETE FROM public."Macro_Journal";
INSERT INTO public."Macro_Journal"(id,transaction_id,accounting_scope,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units,credit_units,source_reference,occurred_at,refreshed_at)
SELECT line_ref,transaction_id,accounting_scope,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units,credit_units,source_reference,occurred_at,transaction_timestamp()
FROM ajine_private.macro_official_journal;
DELETE FROM public."Macro_Ledger";
INSERT INTO public."Macro_Ledger"(id,accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units,refreshed_at)
SELECT md5(jsonb_build_array(accounting_scope,account_code,collection_code,release_ref,rarity_tier)::text),
 accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units,transaction_timestamp()
FROM ajine_private.macro_official_ledger;
SELECT set_config('ajine.macro_report_refresh','no',true);
