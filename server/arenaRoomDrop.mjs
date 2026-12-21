import {isFiveSeatTest,validSeatOwners} from './projectGiveSeats.mjs';
import {randomInt} from 'node:crypto';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const owner=v=>typeof v==='string'&&/^user_[A-Za-z0-9]+$/.test(v)&&v.length<=128;
const unique=(rows,key)=>new Set(rows.map(r=>r[key])).size===rows.length;
// No allocator, generator, payment, mint, or database dependency. Inventory
// was selected when the room was created; Drop randomizes eligible people only.
export function planReservedArenaDrop({room,units,entries,asOf,random=randomInt,fullGiveaway=false}={}){
 const fillMode=fullGiveaway===true&&room?.distributionType==='giveaway'&&room.priceCents===0&&room.entryCapacity===room.offerQuantity;
 if(!uuid.test(room?.id??'')||room.state!=='entry_open'||!positive(room.albumEdition)||!positive(room.offerQuantity)||!positive(room.entryCapacity)||
  !date(room.dropAt)||!date(room.claimDeadline)||!date(asOf)||Date.parse(room.dropAt)>=Date.parse(room.claimDeadline)||
  (!fillMode&&Date.parse(asOf)<Date.parse(room.dropAt))||Date.parse(asOf)>=Date.parse(room.claimDeadline)||
  !['giveaway','purchase_offer'].includes(room.distributionType)||!Number.isSafeInteger(room.priceCents)||room.priceCents<0||
  (room.distributionType==='giveaway'?room.priceCents!==0:room.priceCents===0))throw Error('ARENA_DROP_ROOM_INVALID');
 if(!Array.isArray(units)||units.length!==room.offerQuantity||units.some(u=>!uuid.test(u?.reservationId??'')||u.roomId!==room.id||u.albumEdition!==room.albumEdition||!positive(u.copyNumber)||typeof u.macroSerial!=='string'||!u.macroSerial.trim()||u.microState!=='reserved'||u.macroState!=='reserved')||
  !['reservationId','copyNumber','macroSerial'].every(k=>unique(units,k)))throw Error('ARENA_DROP_RESERVED_PAIRS_INVALID');
 if(!Array.isArray(entries)||entries.length>room.entryCapacity||entries.some(e=>!uuid.test(e?.entryId??'')||e.roomId!==room.id||!owner(e.ownerRef)||!date(e.enteredAt)||Date.parse(e.enteredAt)>Date.parse(asOf)||Date.parse(e.enteredAt)>=Date.parse(room.dropAt))||!unique(entries,'entryId')||!validSeatOwners(entries,room))throw Error('ARENA_DROP_ENTRIES_INVALID');
 if((fillMode||isFiveSeatTest(room))&&entries.length!==room.entryCapacity)throw Error('ARENA_GIVEAWAY_NOT_FULL');
 // Use published offer order: ascending Micro number. Randomize entrants,
 // not the merchandise. With fewer entrants, the unused suffix is returned.
 const ordered=units.slice().sort((a,b)=>a.copyNumber-b.copyNumber);
 const people=entries.slice().sort((a,b)=>a.entryId.localeCompare(b.entryId));
 const n=Math.min(people.length,ordered.length);
 for(let i=0;i<n&&i+1<people.length;i++){
  const offset=random(people.length-i);
  if(!Number.isSafeInteger(offset)||offset<0||offset>=people.length-i)throw Error('ARENA_DROP_RANDOM_INVALID');
  const j=i+offset;[people[i],people[j]]=[people[j],people[i]];
 }
 return {roomId:room.id,entrants:entries.length,offerQuantity:ordered.length,awards:ordered.slice(0,n).map((u,i)=>({reservationId:u.reservationId,entryId:people[i].entryId,ownerRef:people[i].ownerRef,copyNumber:u.copyNumber,macroSerial:u.macroSerial,position:i+1})),unassigned:ordered.slice(n),nextState:n?'claim_open':'closed',newInventorySelections:0,mintAuthorized:false};
}
