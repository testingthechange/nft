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
), confirmed_burns AS (
 SELECT DISTINCT l.album_edition,l.copy_number-e.first_copy_number+1 AS edition_copy
 FROM public."NFT_Burn_Executions" b
 JOIN public."Abum_Registration" r ON r.registration_id=b.registration_id
 JOIN public."NFT_Registry" n ON n.registration_id=b.registration_id
   AND b.nft_identity=lower(n.contract_address)||':'||n.token_id
 JOIN public."AJINE_Album_Campaigns" c ON c.album_id=r.album_id
 JOIN public."Edition_Micro" e ON e.album_campaign=c.id
 JOIN public."Micro_Copy_Log" l ON l.album_edition=e.id
   AND r.album_copy_number='COPY-BETA-'||l.copy_number::text
 WHERE b.status='confirmed' AND b.transaction_hash~*'^0x[0-9a-f]{64}$'
   AND l.copy_number BETWEEN e.first_copy_number AND e.last_copy_number
   AND (l.event_type IN ('standard_issued','arena_issued') OR l.event_type LIKE 'legacy_beta_allocated%')
), burns AS (
 SELECT album_edition,count(*)::int AS edition_burned_copies,
  count(*) FILTER (WHERE edition_copy BETWEEN 1 AND 20)::int AS early_burned_copies
 FROM confirmed_burns GROUP BY album_edition
)
SELECT c.album_id,c.album_title,e.edition_number,i.edition_quantity,i.available_copies,i.reserved_copies,
 i.issued_copies,i.held_copies,i.as_of,t.total_debits,t.total_credits,t.accounts,
 j.journal_entries,j.ledger_postings,j.legacy_beta_copies,
 (j.balanced AND t.valid_lines AND j.ledger_postings=(SELECT count(*) FROM public."Micro_Ledger" l WHERE l.album_edition=e.id)
  AND e.edition_quantity=i.edition_quantity AND t.total_debits=t.total_credits) AS balanced,
 e.backside_color AS backside_color,
 COALESCE(b.edition_burned_copies,0) AS edition_burned_copies,
 COALESCE(b.early_burned_copies,0) AS early_burned_copies
FROM public."Micro_Inventory" i
JOIN public."Edition_Micro" e ON e.id=i.album_edition
JOIN public."AJINE_Album_Campaigns" c ON c.id=e.album_campaign
JOIN totals t ON t.album_edition=e.id
JOIN checks j ON j.album_edition=e.id
LEFT JOIN burns b ON b.album_edition=e.id;
REVOKE ALL ON ajine_private.cereal_micro_ledger_report FROM PUBLIC;
GRANT SELECT ON ajine_private.cereal_micro_ledger_report TO cereal_report_reader;
COMMIT;
