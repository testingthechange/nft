import {verifySealedEditionOrder} from './arenaAllocatedEditionOrder.mjs';

// Internal PO authorization. Fixed, sold-out rooms only. No choice is made
// about partially sold rooms or expansion; those remain explicitly held.
export function planSealedArenaPurchaseOrder(order,{now=Date.now()}={}){
 if(!order||!/^ALBUM-BETA-share_[0-9]+$/.test(order.albumId??'')||typeof order.manifestId!=='string'||!order.manifestId||!Number.isFinite(now))throw Error('ARENA_PO_REQUIRED');
 verifySealedEditionOrder({albumId:order.albumId,manifestId:order.manifestId,edition:order.microEdition,capacity:order.roomCapacity,ceiling:order.reservedCopyQuantity,order});
 if(Date.parse(order.dropAt)>now||Date.parse(order.frozenAt)>now)throw Error('ARENA_PO_NOT_DUE');
 if(order.roomCapacity!==order.reservedCopyQuantity||order.paidQuantity!==order.roomCapacity||order.roomCapacity>100000)throw Error('ARENA_PO_FIXED_SOLD_OUT_REQUIRED');
 const secondChanceCount=Math.floor(order.roomCapacity*0.02);
 return {roomQuantity:order.roomCapacity,originalCount:order.roomCapacity-secondChanceCount,secondChanceCount,macroQuantity:order.roomCapacity+secondChanceCount};
}

// Read the authoritative, immutable commercial PO, not a client supplied
// quantity or a customer request. Return no customer identifiers or payments.
export async function readSealedArenaPurchaseOrder(db,share,{now=Date.now(),withMicroEvidence=false}={}){
 if(!/^share_[0-9]+$/.test(share??''))throw Error('ARENA_PO_SHARE_REQUIRED');
 const albumId='ALBUM-BETA-'+share;
 await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 try{
  if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('COMMERCIAL_DB_MISMATCH');
  const {rows}=await db.query('SELECT album_id,manifest_id,capacity,ceiling,price_cents,reservations_frozen_at,micro_edition_snapshot,arena_purchase_order FROM public.ajine_album_arena_ledger WHERE album_id=$1',[albumId]);
  if(rows.length>1)throw Error('ARENA_PO_LEDGER_AMBIGUOUS');
  const l=rows[0],order=l?.arena_purchase_order;
  if(!order){await db.query('COMMIT');return null;}
  if(l.album_id!==order.albumId||l.manifest_id!==order.manifestId||l.capacity!==order.roomCapacity||l.ceiling!==order.reservedCopyQuantity||!Number.isSafeInteger(l.price_cents)||l.price_cents<1||!l.reservations_frozen_at||new Date(l.reservations_frozen_at).toISOString()!==order.frozenAt)throw Error('ARENA_PO_LEDGER_MISMATCH');
  verifySealedEditionOrder({albumId,manifestId:l.manifest_id,edition:l.micro_edition_snapshot,capacity:l.capacity,ceiling:l.ceiling,order});
  planSealedArenaPurchaseOrder(order,{now});
  const {rows:[counts]}=await db.query("SELECT count(*) FILTER(WHERE status='reserved')::int AS pending,count(*) FILTER(WHERE status='paid')::int AS paid FROM public.ajine_album_arena_orders WHERE album_id=$1",[albumId]);
  const {rows:paid}=await db.query("SELECT s.slot_number,o.order_id FROM public.ajine_album_arena_slots s JOIN public.ajine_album_arena_orders o ON o.order_id=s.order_id WHERE s.album_id=$1 AND o.album_id=$1 AND s.active AND o.status='paid' AND s.customer_id=o.customer_id AND o.paid_at IS NOT NULL AND o.customer_id IS NOT NULL AND o.stripe_payment_intent ~ '^pi_' ORDER BY s.slot_number",[albumId]);
  const {rows:[active]}=await db.query('SELECT count(*)::int AS n FROM public.ajine_album_arena_slots WHERE album_id=$1 AND active',[albumId]);
  const orders=new Map();
  for(const p of paid)orders.set(p.order_id,(orders.get(p.order_id)||0)+1);
  if(counts?.pending!==0||counts.paid!==orders.size||[...orders.values()].some(n=>n>3)||active?.n!==order.paidQuantity||paid.length!==order.paidQuantity||paid.some((p,i)=>p.slot_number!==order.paidSlots[i].slotNumber||p.order_id!==order.paidSlots[i].orderId))throw Error('ARENA_PO_PAID_READBACK_MISMATCH');
  // This stage is pre-allocation only. Never retroactively draw for an issued room.
  if((await db.query('SELECT 1 FROM public.ajine_album_arena_drop_allocations WHERE album_id=$1',[albumId])).rows.length)throw Error('ARENA_PO_ALREADY_ALLOCATED');
  let microEvidence;
  if(withMicroEvidence){
   const s=order.microEdition,range=order.reservedCopyRange;
   const {rows:[copies]}=await db.query(`SELECT count(*) FILTER(WHERE copy_number BETWEEN $4 AND $5)::int AS room_copies,
    count(*) FILTER(WHERE copy_number NOT BETWEEN $4 AND $5)::int AS other_copies
    FROM public.ajine_sandbox_registrations WHERE share_id=$1 AND copy_number BETWEEN $2 AND $3`,[share,s.firstCopy,s.lastCopy,range.first,range.last]);
   if(copies?.room_copies!==0||!Number.isSafeInteger(copies.other_copies)||copies.other_copies<0)throw Error('ARENA_MICRO_ROOM_COPY_CONFLICT');
   microEvidence={roomCopies:copies.room_copies,otherCopies:copies.other_copies};
  }
  await db.query('COMMIT');
  return {order,priceCents:l.price_cents,...(microEvidence?{microEvidence}:{})};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}

