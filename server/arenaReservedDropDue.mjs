// Use database time and only the new, sealed reservation room authority.
// Never select a draft, upcoming room, legacy campaign or expired claim window.
export async function readDueReservedRooms(db,{asOf=null,roomId=null}={}){
 const {rows}=await db.query(`SELECT r.id FROM public."Arena_Rooms" r
 JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=r.id
 WHERE r.state='entry_open' AND r.reservation_request->>'status'='succeeded'
 AND t.drop_at<=COALESCE($1::timestamptz,statement_timestamp())
 AND t.claim_deadline>COALESCE($1::timestamptz,statement_timestamp())
 AND ($2::uuid IS NULL OR r.id=$2::uuid)
 ORDER BY t.drop_at,r.id`,[asOf,roomId]);
 return rows.map(r=>r.id);
}
