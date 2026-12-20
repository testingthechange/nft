// Journal contract for the new Arena. No DB writes or distribution authority.
// The eventual writer must reload the exact paired units under the shared Micro
// edition lock and Macro serial lock, then commit both journals atomically.
const transitions=Object.freeze({reserve:['available','reserved','ARENA_ROOM_RESERVED'],claim:['reserved','issued','ARENA_ROOM_CLAIMED'],release:['reserved','available','ARENA_ROOM_RELEASED']});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const validDate=d=>typeof d==='string'&&Number.isFinite(Date.parse(d));
export function planArenaInventoryMovement({room,units,action,asOf,evidence}={}){
 const transition=transitions[action];
 if(!transition||!uuid.test(room?.id??'')||!positive(room.albumEdition)||!positive(room.offerQuantity)||!validDate(room.claimDeadline)||!validDate(asOf)||!Array.isArray(units)||!units.length||units.length>room.offerQuantity)throw Error('ARENA_MOVEMENT_INVALID');
 if(!['giveaway','purchase_offer'].includes(room.distributionType)||!Number.isSafeInteger(room.priceCents)||room.priceCents<0||(room.distributionType==='giveaway'?room.priceCents!==0:room.priceCents===0&&action==='claim'))throw Error('ARENA_MOVEMENT_PRICE_INVALID');
 const [from,to,eventType]=transition;
 if(action==='reserve'&&(room.state!=='draft'||units.length!==room.offerQuantity||Date.parse(asOf)>=Date.parse(room.claimDeadline)))throw Error('ARENA_RESERVE_INVALID');
 if(action==='claim'&&(room.state!=='claim_open'||Date.parse(asOf)>=Date.parse(room.claimDeadline)||units.length!==1||evidence?.verified!==true||evidence.roomId!==room.id||evidence.reservationId!==units[0].reservationId||evidence.winnerId!==units[0].winnerId||!evidence.winnerId||typeof evidence.claimRef!=='string'||!evidence.claimRef||evidence.amountCents!==room.priceCents||(room.priceCents===0?evidence.kind!=='free_acceptance':evidence.kind!=='payment_confirmed')))throw Error('ARENA_CLAIM_EVIDENCE_REQUIRED');
 const dropRelease=room.state==='entry_closed'&&evidence?.verified===true&&evidence.kind==='unassigned_at_drop'&&evidence.roomId===room.id&&Array.isArray(evidence.reservationIds)&&evidence.reservationIds.length===units.length&&new Set(evidence.reservationIds).size===units.length&&units.every(u=>evidence.reservationIds.includes(u.reservationId));
 if(action==='release'&&!(dropRelease||room.state==='cancelled'||(['claim_open','expired'].includes(room.state)&&Date.parse(asOf)>=Date.parse(room.claimDeadline))))throw Error('ARENA_RELEASE_NOT_DUE');
 const seen={copy:new Set(),serial:new Set(),reservation:new Set()},entries=[];
 for(const u of units){
  if(!uuid.test(u?.reservationId??'')||u.roomId!==room.id||u.albumEdition!==room.albumEdition||!positive(u.copyNumber)||typeof u.macroSerial!=='string'||!u.macroSerial.trim()||u.microState!==from||u.macroState!==from||seen.copy.has(u.copyNumber)||seen.serial.has(u.macroSerial)||seen.reservation.has(u.reservationId))throw Error('ARENA_MOVEMENT_PAIR_CONFLICT');
  seen.copy.add(u.copyNumber);seen.serial.add(u.macroSerial);seen.reservation.add(u.reservationId);
  const base='arena-room:'+room.id+':'+u.reservationId;
  const ref=base+':'+action;
  const postings=(fromAccount,toAccount)=>[{account:toAccount,debitUnits:1,creditUnits:0},{account:fromAccount,debitUnits:0,creditUnits:1}];
  entries.push({reservationId:u.reservationId,roomId:room.id,sourceReference:ref,originalReservationRef:action==='reserve'?null:base+':reserve',eventType,action,from,to,occurredAt:asOf,claimRef:action==='claim'?evidence.claimRef:null,
   micro:{albumEdition:u.albumEdition,copyNumber:u.copyNumber,eventRef:ref+':micro',eventType:eventType.toLowerCase(),postings:postings(from,to)},
   macro:{cardSerialId:u.macroSerial,eventRef:ref+':macro',postings:postings({available:'INVENTORY_ASSET',reserved:'RESERVED_CARDS',issued:'PRINTED_CARDS'}[from],{available:'INVENTORY_ASSET',reserved:'RESERVED_CARDS',issued:'PRINTED_CARDS'}[to])}});
 }
 return {roomId:room.id,action,quantity:entries.length,entries,inventoryChanged:false,journalChanged:false,reservationAuthorized:false,distributionAuthorized:false};
}

