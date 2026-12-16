import {verifyAllocatedEditionOrder} from './arenaAllocatedEditionOrder.mjs';
// Independent readback for a persisted, paid Arena registration with an Edition snapshot.
// Legacy unsnapshotted registrations remain legacy; neither this reader nor the API may stamp them.
const positive=n=>Number.isSafeInteger(n)&&n>0;
export function validateArenaRegistrationSnapshot(s,copy){
 if(!s||!['editionId','editionNumber','quantity','firstCopy','lastCopy'].every(k=>positive(s[k]))||s.lastCopy-s.firstCopy+1!==s.quantity||!/^#[0-9a-f]{6}$/i.test(s.backsideColor??'')||!positive(copy)||copy<s.firstCopy||copy>s.lastCopy)throw Error('ARENA_REGISTRATION_EDITION_INVALID');
 return {editionId:s.editionId,editionNumber:s.editionNumber,quantity:s.quantity,firstCopy:s.firstCopy,lastCopy:s.lastCopy,backsideColor:s.backsideColor};
}
export async function readArenaRegistrationEdition(client,reg){
 const slot=Number(reg.arena_slot_number??0);
 if(!slot)return null;
 if(!positive(slot))throw Error('ARENA_SLOT_INVALID');
 if(!reg.micro_edition_snapshot)return null; // historical reads, never a new issuance
 const edition=validateArenaRegistrationSnapshot(reg.micro_edition_snapshot,Number(reg.copy_number));
 const {rows}=await client.query(`SELECT l.micro_edition_snapshot,l.manifest_id,l.ceiling,l.capacity,l.arena_purchase_order,d.assignments
 FROM public.ajine_album_arena_ledger l
 JOIN public.ajine_album_arena_drop_allocations d ON d.album_id=l.album_id AND d.manifest_id=l.manifest_id
 JOIN public.ajine_album_arena_orders o ON o.album_id=l.album_id
 JOIN public.ajine_album_arena_slots s ON s.album_id=o.album_id AND s.order_id=o.order_id AND s.customer_id=o.customer_id
 CROSS JOIN LATERAL jsonb_array_elements(d.assignments) a
 WHERE l.album_id='ALBUM-BETA-'||$1 AND l.reservations_frozen_at IS NOT NULL
 AND o.order_id::text=$2 AND o.customer_id=$3 AND o.stripe_session_id=$4 AND o.stripe_payment_intent=$5 AND o.status='paid' AND o.paid_at IS NOT NULL AND o.price_cents=$8 AND l.price_cents=$8
 AND s.slot_number=$6 AND s.active AND a->>'paid'='true' AND a->>'orderId'=o.order_id::text AND a->>'slotNumber'=s.slot_number::text AND a->>'copyNumber'=$7::text
 AND (SELECT p."publishId"=l.manifest_id AND p.release_type='arena' FROM public.player_manifests p WHERE p.share_id=$1 ORDER BY p.id DESC LIMIT 1) IS TRUE
 `,[reg.share_id,reg.order_number,reg.clerk_user_id,reg.stripe_session_id,reg.transaction_number,slot,Number(reg.copy_number),Number(reg.amount_cents)]);
 const r=rows[0];
 if(rows.length!==1||typeof r.manifest_id!=='string'||!r.manifest_id||!positive(r.capacity)||!positive(r.ceiling)||r.capacity>r.ceiling||r.ceiling>edition.quantity||slot>r.capacity||!r.micro_edition_snapshot||Object.keys(edition).some(k=>r.micro_edition_snapshot[k]!==edition[k]))throw Error('ARENA_REGISTRATION_EDITION_READBACK_FAILED');
 const po=verifyAllocatedEditionOrder({albumId:'ALBUM-BETA-'+reg.share_id,manifestId:r.manifest_id,edition,capacity:r.capacity,ceiling:r.ceiling,order:r.arena_purchase_order,assignments:r.assignments});
 const matching=r.assignments.find(a=>a.slotNumber===slot);
 if(!matching?.paid||matching.copyNumber!==Number(reg.copy_number)||matching.orderId!==reg.order_number)throw Error('ARENA_REGISTRATION_EDITION_READBACK_FAILED');
 return Object.freeze({slotNumber:slot,manifestId:r.manifest_id,roomCeiling:r.ceiling,roomCapacity:r.capacity,purchaseOrderId:po.purchaseOrderId});
}
