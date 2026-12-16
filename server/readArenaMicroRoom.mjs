import {verifyAllocatedEditionOrder} from './arenaAllocatedEditionOrder.mjs';
// Authoritative frozen room readback. No client request values or test ping accepted.
export async function readArenaMicroRoom(db,albumId){
 if(!/^ALBUM-BETA-share_[0-9]+$/.test(albumId??''))throw Error('ARENA_ALBUM_REQUIRED');
 const share=albumId.slice('ALBUM-BETA-'.length);
 await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 try{
  if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('COMMERCIAL_DB_MISMATCH');
  const rooms=(await db.query(`SELECT l.manifest_id,l.micro_edition_snapshot,l.capacity,l.ceiling,l.arena_purchase_order,d.assignments,d.gathering_inspected_at
   FROM public.ajine_album_arena_ledger l JOIN public.ajine_album_arena_drop_allocations d ON d.album_id=l.album_id AND d.manifest_id=l.manifest_id
   WHERE l.album_id=$1 AND l.reservations_frozen_at IS NOT NULL AND d.gathering_inspected_at IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM public.ajine_album_arena_orders o WHERE o.album_id=l.album_id AND o.status='reserved')`,[albumId])).rows;
  const r=rooms[0];if(rooms.length!==1||!r.micro_edition_snapshot)throw Error('ARENA_MICRO_ROOM_NOT_READY');
  const po=verifyAllocatedEditionOrder({albumId,manifestId:r.manifest_id,edition:r.micro_edition_snapshot,capacity:r.capacity,ceiling:r.ceiling,order:r.arena_purchase_order,assignments:r.assignments});
  const active=(await db.query('SELECT count(*)::int AS n FROM public.ajine_album_arena_slots WHERE album_id=$1 AND active',[albumId])).rows[0];
  const {rows:paidRows}=await db.query(`SELECT s.slot_number AS "slotNumber",o.order_id::text AS "orderId",r.id::text AS "registrationId",r.copy_number::int AS "copyNumber",r.micro_edition_snapshot AS "microEdition",
    (r.id IS NOT NULL AND r.arena_gathering_inspected_at IS NOT NULL AND own.id IS NOT NULL AND r.micro_edition_snapshot=$2::jsonb) AS verified
   FROM public.ajine_album_arena_slots s JOIN public.ajine_album_arena_orders o ON o.album_id=s.album_id AND o.order_id=s.order_id AND o.customer_id=s.customer_id
   LEFT JOIN public.ajine_sandbox_registrations r ON r.stripe_session_id=o.stripe_session_id AND r.arena_slot_number=s.slot_number AND r.share_id=$3 AND r.clerk_user_id=o.customer_id AND r.order_number=o.order_id::text AND r.transaction_number=o.stripe_payment_intent AND r.amount_cents=o.price_cents
   LEFT JOIN public.ownership_records own ON own.share_id=r.share_id AND own.clerk_user_id=r.clerk_user_id AND own.copy_id='BETA-'||r.id::text AND own.copy_number::text='BETA-'||r.copy_number::text AND own.ownership_status='beta_registered' AND own.playback_rights='none' AND own.registered_at IS NOT NULL AND own."Order_Number__"=r.order_number AND own."Transaction_Number_"=r.transaction_number
   WHERE s.album_id=$1 AND s.active AND o.status='paid' AND o.paid_at IS NOT NULL ORDER BY s.slot_number`,[albumId,JSON.stringify(r.micro_edition_snapshot),share]);
  if(active?.n!==paidRows.length||po.paidQuantity!==paidRows.length)throw Error('ARENA_MICRO_ACTIVE_COUNT_MISMATCH');
  // Public sales may register after the reserved room range before the drop.
  // Those verified pending Standard registrations are not pre-existing room
  // issuance; the existing Micro journal checks still forbid prior postings.
  const other=(await db.query(`SELECT count(*)::int AS n FROM public.ajine_sandbox_registrations x
   WHERE x.share_id=$1 AND x.copy_number BETWEEN $2 AND $3 AND NOT(x.id::text=ANY($4::text[]))
   AND NOT (x.arena_slot_number=0 AND x.copy_number>$5 AND x.micro_edition_snapshot=$6::jsonb
   AND x.stripe_session_id ~ '^cs_test_' AND x.transaction_number ~ '^pi_' AND EXISTS(
    SELECT 1 FROM public.ownership_records own WHERE own.share_id=x.share_id AND own.clerk_user_id=x.clerk_user_id AND own.copy_id='BETA-'||x.id::text AND own.copy_number::text='BETA-'||x.copy_number::text AND own.ownership_status='beta_registered' AND own."Order_Number__"=x.order_number AND own."Transaction_Number_"=x.transaction_number))`,[share,r.micro_edition_snapshot.firstCopy,r.micro_edition_snapshot.lastCopy,paidRows.map(x=>x.registrationId).filter(Boolean),po.copyRange.last,JSON.stringify(r.micro_edition_snapshot)])).rows[0];
  const conflict=(await db.query(`SELECT count(*)::int AS n FROM public.ajine_sandbox_registrations WHERE share_id=$1 AND copy_number BETWEEN (SELECT min((a->>'copyNumber')::integer) FROM jsonb_array_elements($2::jsonb) a) AND (SELECT max((a->>'copyNumber')::integer) FROM jsonb_array_elements($2::jsonb) a) AND NOT(id::text=ANY($3::text[]))`,[share,JSON.stringify(r.assignments),paidRows.map(x=>x.registrationId).filter(Boolean)])).rows[0];
  await db.query('ROLLBACK');
  return {albumId,manifestId:r.manifest_id,purchaseOrderId:po.purchaseOrderId,edition:r.micro_edition_snapshot,capacity:r.capacity,ceiling:r.ceiling,assignments:r.assignments,paidRows,otherCopies:other.n,otherRoomCopies:conflict.n};
 }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
}
