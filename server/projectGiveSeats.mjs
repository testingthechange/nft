export const projectRoom='f5f046fe-8903-4549-8930-ce1543032c37';
export function isFiveSeatTest(room){
 return room?.id===projectRoom&&room.entryCapacity===10&&room.offerQuantity===10&&
  room.distributionType==='giveaway'&&room.priceCents===0;
}
export function validSeatOwners(entries,room){
 const counts=new Map();
 const limit=isFiveSeatTest(room)?5:1;
 for(const entry of entries){
  const count=(counts.get(entry.ownerRef)||0)+1;
  if(count>limit)return false;
  counts.set(entry.ownerRef,count);
 }
 return true;
}

// Use both entrants, including the non-winner, from the original closed Arena test.
export async function testMembers(db){
 const {rows}=await db.query(`SELECT en.owner_ref FROM ajine_private.arena_reserved_room_entries en
  JOIN public."Arena_Rooms" r ON r.id=en.room_id
  WHERE r.id='d8f4980f-b35d-45b3-8e0f-20a17ad03001' AND r.room_number='BETA-TEST-001'
   AND r.state='closed' AND r.entry_capacity=2`);
 const ids=rows.map(row=>row.owner_ref);
 return ids.length===2&&ids[0]!==ids[1]&&ids.every(id=>/^user_[A-Za-z0-9]{1,123}$/.test(id))?ids:[];
}
