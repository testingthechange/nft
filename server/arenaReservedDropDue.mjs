// Use database time and only the new, sealed reservation room authority.
// Never select a draft, upcoming room, legacy campaign or expired claim window.
export async function readDueReservedRooms(db,{asOf=null,roomId=null,fullGiveaway=false}={}){
 const {rows}=await db.query(`SELECT r.id FROM public."Arena_Rooms" r
 JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=r.id
 WHERE r.state='entry_open' AND r.reservation_request->>'status'='succeeded'
 AND (CASE WHEN $3::boolean AND t.distribution_type='giveaway' AND t.price_cents=0 AND t.entry_capacity=t.offer_quantity
  THEN (SELECT count(*) FROM ajine_private.arena_reserved_room_entries en WHERE en.room_id=r.id)=t.entry_capacity
  ELSE t.drop_at<=COALESCE($1::timestamptz,statement_timestamp()) END)
 AND t.claim_deadline>COALESCE($1::timestamptz,statement_timestamp())
 AND ($2::uuid IS NULL OR r.id=$2::uuid)
 ORDER BY t.drop_at,r.id`,[asOf,roomId,fullGiveaway===true]);
 return rows.map(r=>r.id);
}
