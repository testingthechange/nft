// Works against both the legacy journal and extended schema, before any migration.
// Account shape ensures the inventory line carries the root serial.
export const unavailableMacroPredicate = `j.account_code='INVENTORY_ASSET' AND (
 j.event_type='PRINT_CONFIRMED' OR (j.event_type='ARENA_ROOM_RESERVED' AND NOT EXISTS (
 SELECT 1 FROM ajine_private.collection1_inventory_journal t
 WHERE t.event_key IN (replace(j.event_key,':reserve:macro',':release:macro'),replace(j.event_key,':reserve:macro',':claim-transfer:macro'))
 AND t.card_serial_id=j.card_serial_id AND t.account_code='INVENTORY_ASSET'
 AND t.event_type IN ('ARENA_ROOM_RELEASED','ARENA_ROOM_CLAIM_TRANSFER'))))`;
