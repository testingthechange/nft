CREATE OR REPLACE VIEW ajine_private.cereal_macro_journal_summary AS
WITH tx AS (
 SELECT accounting_scope,transaction_id,event_type,count(*)::bigint AS lines,
 sum(debit_units)::bigint AS debits,sum(credit_units)::bigint AS credits
 FROM ajine_private.macro_official_journal GROUP BY accounting_scope,transaction_id,event_type
)
SELECT accounting_scope,event_type,count(*)::bigint AS transactions,sum(lines)::bigint AS journal_lines,
 sum(debits)::bigint AS debits,sum(credits)::bigint AS credits,
 bool_and(debits=credits AND debits>0) AS balanced
FROM tx GROUP BY accounting_scope,event_type;
CREATE OR REPLACE VIEW ajine_private.cereal_macro_ledger_summary AS
SELECT accounting_scope,collection_code,account_code,
 sum(debit_units)::bigint AS debits,sum(credit_units)::bigint AS credits
FROM ajine_private.macro_official_ledger GROUP BY accounting_scope,collection_code,account_code;
REVOKE ALL ON ajine_private.cereal_macro_journal_summary,ajine_private.cereal_macro_ledger_summary FROM PUBLIC;
GRANT SELECT ON ajine_private.cereal_macro_journal_summary,ajine_private.cereal_macro_ledger_summary TO cereal_report_reader;
