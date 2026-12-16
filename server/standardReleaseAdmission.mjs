// Arena mode never changes. Public copies enter the existing Standard pipeline
// only after the exact modern room has allocated/registered its sealed range.
// No presale slot or copy inside the room can enter the Standard printer.
export const standardRegistrationEligibility = `r.arena_slot_number=0 AND (
 (SELECT p.release_type FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1)='standard'
 OR (r.micro_edition_snapshot IS NOT NULL AND EXISTS (
 SELECT 1 FROM public.ajine_album_arena_ledger l
 JOIN public.ajine_album_arena_drop_allocations d ON d.album_id=l.album_id AND d.manifest_id=l.manifest_id
 JOIN LATERAL (SELECT p.release_type,p."publishId" AS manifest_id FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1) m ON true
 WHERE l.album_id='ALBUM-BETA-'||r.share_id AND m.release_type='arena' AND m.manifest_id=l.manifest_id
 AND r.micro_edition_snapshot=l.micro_edition_snapshot AND l.closed=true AND l.reservations_frozen_at IS NOT NULL AND d.gathering_inspected_at IS NOT NULL
 AND l.arena_purchase_order->>'schema'='arena.purchase-order.v1'
 AND l.arena_purchase_order->>'purchaseOrderId' LIKE 'arena-po-%'
 AND l.arena_purchase_order->>'paidQuantity'=l.capacity::text AND l.capacity=l.ceiling
 AND l.arena_purchase_order->'reservedCopyRange'->>'last' ~ '^[1-9][0-9]*$'
 AND r.copy_number::bigint>(l.arena_purchase_order->'reservedCopyRange'->>'last')::bigint
 )))`;
export async function readStandardRegistrationEligibility(db,{shareId,registrationId,manifestId}={}){
 if(!/^share_[0-9]+$/.test(shareId??'')||! /^[1-9][0-9]*$/.test(registrationId??''))return false;
 const rows=(await db.query(`SELECT r.id FROM public.ajine_sandbox_registrations r WHERE r.share_id=$1 AND r.id::text=$2 AND ${standardRegistrationEligibility}
 ${manifestId? 'AND (SELECT p."publishId" FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1)=$3':''}`,[shareId,registrationId,...(manifestId?[manifestId]:[])])).rows;
 return rows.length===1;
}
