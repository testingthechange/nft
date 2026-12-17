-- Aggregate-only view of real serial print outflows, including Second Chance.
-- Existing budget tiers already include legacy dilution. New serial lineage changes
-- the effective product rarity but never creates a second unit.
CREATE OR REPLACE VIEW ajine_private.cereal_macro_pulls_report AS
WITH budget AS (
 SELECT rarity_tier AS rarity, sum(lifetime_max_supply)::bigint AS units
 FROM ajine_private.mystery_release_supply
 WHERE edition_code='GLOBAL-MACRO-I' GROUP BY rarity_tier
), lineage AS (
 SELECT l.source_serial,l.source_rarity,l.destination_rarity
 FROM public."Dilution_Serial_Log" l
 JOIN public."AJINE_Macro_Allocation_Requests" r ON r.id=l.request_id
 WHERE r.allocation_status='confirmed' AND r.macro_transfer_ref=l.transaction_ref::text
 AND l.source_collection='STREET-PHARAOHS' AND l.source_rarity='Common'
 AND l.macro_intake_rarity='Common' AND r.collection_code=l.destination_collection
 AND r.source_collection_code='STREET-PHARAOHS'
 AND r.confirmed_inventory_qty=r.requested_inventory_qty AND r.confirmed_inventory_qty>0
), supply AS (
 SELECT rarity,sum(units)::bigint AS units FROM (
  SELECT rarity,units FROM budget
  UNION ALL SELECT source_rarity,-count(*)::bigint FROM lineage GROUP BY source_rarity
  UNION ALL SELECT destination_rarity,count(*)::bigint FROM lineage GROUP BY destination_rarity
 ) s GROUP BY rarity
), prints AS (
 SELECT COALESCE(l.destination_rarity,j.rarity_tier) AS rarity,
        sum(j.credit_units)::bigint AS pulled
 FROM ajine_private.collection1_inventory_journal j
 LEFT JOIN lineage l ON l.source_serial=j.card_serial_id
 WHERE j.collection_code='STREET-PHARAOHS' AND j.event_type='PRINT_CONFIRMED'
 AND j.account_code='INVENTORY_ASSET'
 GROUP BY COALESCE(l.destination_rarity,j.rarity_tier)
)
SELECT COALESCE(s.rarity,p.rarity) AS rarity,
 s.units AS supply,COALESCE(p.pulled,0)::bigint AS pulled,
 (SELECT lifetime_max_supply FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I') AS capacity
FROM supply s FULL JOIN prints p ON p.rarity=s.rarity;
REVOKE ALL ON ajine_private.cereal_macro_pulls_report FROM PUBLIC;
GRANT SELECT ON ajine_private.cereal_macro_pulls_report TO cereal_report_reader;
