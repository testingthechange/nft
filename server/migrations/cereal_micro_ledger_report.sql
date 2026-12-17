BEGIN;
-- Public Cereal receives only album-level totals, never copy identities or journal references.
CREATE OR REPLACE VIEW ajine_private.cereal_micro_ledger_report AS
WITH accounts AS (
 SELECT album_edition,account,sum(debit_units)::bigint AS debits,sum(credit_units)::bigint AS credits,
   bool_and(debit_units>=0 AND credit_units>=0 AND ((debit_units=0)<>(credit_units=0))) AS valid_lines
 FROM public."Micro_Ledger" GROUP BY album_edition,account
), totals AS (
 SELECT album_edition,sum(debits)::bigint AS total_debits,sum(credits)::bigint AS total_credits,
   bool_and(valid_lines) AS valid_lines,
   jsonb_agg(jsonb_build_object('account',account,'debits',debits,'credits',credits) ORDER BY account) AS accounts
 FROM accounts GROUP BY album_edition
), journal_check AS (
 SELECT j.album_edition,j.id,j.event_type,j.quantity,count(l.id)::int AS postings,
   COALESCE(sum(l.debit_units),0)=j.quantity AND COALESCE(sum(l.credit_units),0)=j.quantity
   AND count(l.id)>=2 AND bool_and(l.album_edition=j.album_edition) AS balanced
 FROM public."Micro_Journal" j LEFT JOIN public."Micro_Ledger" l ON l.journal_entry=j.id
 GROUP BY j.album_edition,j.id,j.event_type,j.quantity
), checks AS (
 SELECT album_edition,count(*)::int AS journal_entries,sum(postings)::int AS ledger_postings,
   bool_and(balanced) AS balanced,
   count(*) FILTER(WHERE event_type LIKE 'legacy_beta_allocated%')::int AS legacy_beta_copies
 FROM journal_check GROUP BY album_edition
)
SELECT c.album_id,c.album_title,e.edition_number,i.edition_quantity,i.available_copies,i.reserved_copies,
 i.issued_copies,i.held_copies,i.as_of,t.total_debits,t.total_credits,t.accounts,
 j.journal_entries,j.ledger_postings,j.legacy_beta_copies,
 (j.balanced AND t.valid_lines AND j.ledger_postings=(SELECT count(*) FROM public."Micro_Ledger" l WHERE l.album_edition=e.id)
  AND e.edition_quantity=i.edition_quantity AND t.total_debits=t.total_credits) AS balanced,
 e.backside_color AS backside_color
FROM public."Micro_Inventory" i
JOIN public."Edition_Micro" e ON e.id=i.album_edition
JOIN public."AJINE_Album_Campaigns" c ON c.id=e.album_campaign
JOIN totals t ON t.album_edition=e.id
JOIN checks j ON j.album_edition=e.id;
REVOKE ALL ON ajine_private.cereal_micro_ledger_report FROM PUBLIC;
GRANT SELECT ON ajine_private.cereal_micro_ledger_report TO cereal_report_reader;
COMMIT;
