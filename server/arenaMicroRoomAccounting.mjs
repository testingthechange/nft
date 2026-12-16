import {randomUUID} from 'node:crypto';
import {validateArenaRegistrationSnapshot} from './arenaRegistrationEditionRead.mjs';
import {arenaStageReserveEntry} from './arenaRoomStageRef.mjs';
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const positive=n=>integer(n)&&n>0;
const same=(a,b)=>a&&b&&Object.keys(a).every(k=>a[k]===b[k]);
const key=(s,n)=>s.editionId+':'+n;
// Account the existing sealed commercial range, not Macro demand or reward quantities.
// Paid positions are issued; unpaid positions remain reserved (never issued or public stock).
export function planArenaMicroRoom({albumId,manifestId,edition,capacity,ceiling,assignments,paidRows,otherCopies=0,otherRoomCopies=0}={}){
 if(!/^ALBUM-BETA-share_[0-9]+$/.test(albumId??'')||typeof manifestId!=='string'||!manifestId||manifestId.length>100||!positive(capacity)||!positive(ceiling)||capacity>ceiling||ceiling>100000||!Array.isArray(assignments)||assignments.length!==ceiling||!Array.isArray(paidRows)||!integer(otherCopies)||otherRoomCopies!==0)throw Error('ARENA_MICRO_ROOM_INVALID');
 const s=validateArenaRegistrationSnapshot(edition,edition?.firstCopy);
 const copies=[...assignments].sort((a,b)=>a.copyNumber-b.copyNumber);
 if(copies.some((a,i)=>!positive(a.copyNumber)||a.copyNumber<s.firstCopy||a.copyNumber>s.lastCopy||(i>0&&a.copyNumber!==copies[i-1].copyNumber+1)))throw Error('ARENA_MICRO_ROOM_RANGE_INVALID');
 const slots=new Set(),registered=new Set(),paid=new Map();
 for(const p of paidRows){
  if(!positive(p.slotNumber)||p.slotNumber>capacity||paid.has(p.slotNumber)||!positive(p.copyNumber)||typeof p.orderId!=='string'||!p.orderId||!/^\d+$/.test(p.registrationId??'')||registered.has(p.registrationId)||p.verified!==true||!same(s,p.microEdition))throw Error('ARENA_MICRO_PAID_REGISTRATION_INVALID');
  paid.set(p.slotNumber,p);registered.add(p.registrationId);
 }
 const entries=assignments.map(a=>{
  if(!positive(a.slotNumber)||a.slotNumber>ceiling||slots.has(a.slotNumber)||typeof a.paid!=='boolean')throw Error('ARENA_MICRO_SLOT_INVALID');
  slots.add(a.slotNumber);
  const p=paid.get(a.slotNumber);
  if(a.paid){
   if(!p||p.copyNumber!==a.copyNumber||p.orderId!==a.orderId)throw Error('ARENA_MICRO_ASSIGNMENT_MISMATCH');
   paid.delete(a.slotNumber);
   return {copyNumber:a.copyNumber,slotNumber:a.slotNumber,eventRef:'micro-v2:commercial-registration:'+p.registrationId,eventType:'arena_issued',account:'issued',sourceReference:'commercial_sandbox_registration:'+p.registrationId};
  }
  if(p||a.orderId!=null)throw Error('ARENA_MICRO_UNPAID_ASSIGNMENT_MISMATCH');
  return {copyNumber:a.copyNumber,slotNumber:a.slotNumber,eventRef:'micro-v2:arena-reserved:'+key(s,a.copyNumber),eventType:'arena_reserved',account:'reserved',sourceReference:'arena:'+albumId+':'+manifestId+':'+a.slotNumber};
 }).sort((a,b)=>a.copyNumber-b.copyNumber);
 if(paid.size||!entries.some(a=>a.account==='issued'))throw Error('ARENA_MICRO_PAID_REGISTRATION_MISSING');
 const issued=entries.filter(a=>a.account==='issued').length;
 return {albumId,manifestId,edition:s,first:copies[0].copyNumber,last:copies.at(-1).copyNumber,ceiling,issued,reserved:ceiling-issued,otherCopies,entries};
}
export async function checkExisting(db,s,p,creditAccount="available"){
 const j=(await db.query('SELECT id,quantity,event_type,source_channel,source_reference FROM public."Micro_Journal" WHERE album_edition=$1 AND event_ref=$2',[s.editionId,p.eventRef])).rows;
 if(j.length!==1||j[0].quantity!==1||j[0].event_type!==p.eventType||j[0].source_channel!=='arena'||j[0].source_reference!==p.sourceReference)throw Error('ARENA_MICRO_JOURNAL_CONFLICT');
 const l=(await db.query('SELECT account,debit_units,credit_units FROM public."Micro_Ledger" WHERE album_edition=$1 AND journal_entry=$2',[s.editionId,j[0].id])).rows;
 if(l.length!==2||!l.some(x=>x.account===p.account&&x.debit_units===1&&x.credit_units===0)||!l.some(x=>x.account===creditAccount&&x.debit_units===0&&x.credit_units===1))throw Error('ARENA_MICRO_LEDGER_CONFLICT');
}
export async function verifyBalances(db,s,b){
 const accounts=['edition_supply','available','reserved','issued','held'];
 const expected={edition_supply:s.quantity,available:b.available_copies,reserved:b.reserved_copies,issued:b.issued_copies,held:b.held_copies};
 if(b.edition_quantity!==s.quantity||accounts.some(a=>!integer(expected[a]))||expected.available+expected.reserved+expected.issued+expected.held!==s.quantity)throw Error('ARENA_MICRO_BALANCE_MISMATCH');
 const {rows}=await db.query(`SELECT account,sum(debit_units)::bigint AS debits,sum(credit_units)::bigint AS credits FROM public."Micro_Ledger" WHERE album_edition=$1 GROUP BY account`,[s.editionId]);
 const found=new Set();
 let debits=0,credits=0;
 for(const x of rows){
  const d=Number(x.debits),c=Number(x.credits);
  if(!accounts.includes(x.account)||found.has(x.account)||!integer(d)||!integer(c)||(x.account==='edition_supply'?c-d:d-c)!==expected[x.account])throw Error('ARENA_MICRO_LEDGER_BALANCE_MISMATCH');
  found.add(x.account);debits+=d;credits+=c;
 }
 if(debits!==credits||accounts.some(k=>!found.has(k)&&expected[k]!==0))throw Error('ARENA_MICRO_LEDGER_BALANCE_MISMATCH');
 const bad=(await db.query(`SELECT count(*)::int AS n FROM (SELECT j.id FROM public."Micro_Journal" j LEFT JOIN public."Micro_Ledger" l ON l.journal_entry=j.id WHERE j.album_edition=$1 GROUP BY j.id,j.quantity HAVING count(l.id)<2 OR COALESCE(sum(l.debit_units),0)<>j.quantity OR COALESCE(sum(l.credit_units),0)<>j.quantity OR NOT COALESCE(bool_and(l.album_edition=j.album_edition),false)) invalid`,[s.editionId])).rows[0];
 if(bad?.n!==0)throw Error('ARENA_MICRO_UNBALANCED_JOURNAL');
}
export async function addEntry(db,s,{eventRef,eventType,sourceChannel,sourceReference,quantity,postings,copyNumber},stamp){
 const id=randomUUID();
 await db.query('INSERT INTO public."Micro_Journal"(id,album_edition,event_ref,event_type,source_channel,quantity,source_reference,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,s.editionId,eventRef,eventType,sourceChannel,quantity,sourceReference,stamp]);
 for(const [account,debit,credit,balance] of postings)await db.query('INSERT INTO public."Micro_Ledger"(id,album_edition,journal_entry,posting_ref,account,debit_units,credit_units,balance_after,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[randomUUID(),s.editionId,id,eventRef+':'+account,account,debit,credit,balance,stamp]);
 if(copyNumber!==undefined)await db.query('INSERT INTO public."Micro_Copy_Log"(id,album_edition,event_ref,copy_number,event_type,source_channel,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),s.editionId,eventRef,copyNumber,eventType,sourceChannel,stamp]);
}
// Modern rooms issue from the already reserved room entrance, never available twice.
// The full room is checked in one transaction; no partial conversion is accepted.
async function issueStagedRoom(db,{room,p,s,b,stamp}){
 const {rows:receipts}=await db.query('SELECT receipt FROM ajine_private.arena_room_entrance_receipts WHERE purchase_order_id=$1 AND album_id=$2 FOR SHARE',[room.purchaseOrderId,p.albumId]);
 const r=receipts[0]?.receipt;
 if(receipts.length!==1||r?.schema!=='arena.room-entrance.v1'||r.purchaseOrderId!==room.purchaseOrderId||r.albumId!==p.albumId||r.manifestId!==p.manifestId||!same(s,r.microEdition)||
  r.roomReady!==true||r.microReserved!==true||r.distributionAuthorized!==false||p.issued!==p.ceiling||r.roomQuantity!==p.ceiling||r.copyRange?.first!==p.first||r.copyRange?.last!==p.last||
  !Array.isArray(r.products)||r.products.length!==p.entries.length||r.products.some((x,i)=>x.micro?.copyNumber!==p.entries[i].copyNumber||x.micro.editionId!==s.editionId))throw Error('ARENA_MICRO_ENTRANCE_RECEIPT_REQUIRED');
 const reservations=p.entries.map(a=>arenaStageReserveEntry({purchaseOrderId:room.purchaseOrderId},a.copyNumber));
 const log=async()=>(await db.query('SELECT event_ref,copy_number,event_type,source_channel FROM public."Micro_Copy_Log" WHERE album_edition=$1 AND copy_number BETWEEN $2 AND $3 ORDER BY copy_number',[s.editionId,p.first,p.last])).rows;
 const valid=(rows,issued)=>{
  const entries=[...reservations,...(issued?p.entries:[])],map=new Map(entries.map(e=>[e.eventRef,e]));
  return rows.length===entries.length&&new Set(rows.map(x=>x.event_ref)).size===entries.length&&rows.every(x=>{const e=map.get(x.event_ref);return e&&x.copy_number===e.copyNumber&&x.event_type===e.eventType&&x.source_channel==='arena';});
 };
 const previous=await log(),replay=previous.length===2*p.entries.length;
 if(!valid(previous,replay))throw Error('ARENA_MICRO_RESERVED_LOG_CONFLICT');
 for(const e of reservations)await checkExisting(db,s,e);
 if(!replay){
  if(b.reserved_copies<p.ceiling)throw Error('ARENA_MICRO_INSUFFICIENT_RESERVED');
  for(const a of p.entries){
   b.reserved_copies--;b.issued_copies++;
   await addEntry(db,s,{...a,quantity:1,sourceChannel:'arena',postings:[['issued',1,0,b.issued_copies],['reserved',0,1,b.reserved_copies]]},stamp);
  }
  const {rows}=await db.query('UPDATE public."Micro_Inventory" SET available_copies=$2,issued_copies=$3,reserved_copies=$4,as_of=$5 WHERE id=$1 RETURNING *',[b.id,b.available_copies,b.issued_copies,b.reserved_copies,stamp]);
  if(rows.length!==1||['available_copies','issued_copies','reserved_copies','held_copies','edition_quantity'].some(k=>rows[0][k]!==b[k]))throw Error('ARENA_MICRO_POST_READBACK_FAILED');
  await verifyBalances(db,s,rows[0]);
  if(!valid(await log(),true))throw Error('ARENA_MICRO_POST_READBACK_FAILED');
 }
 for(const e of p.entries)await checkExisting(db,s,e,'reserved');
 return replay;
}
// Dedicated idle NFT DB client. Only an independently read, frozen commercial room is accepted.
// Default rollback; no scheduler calls this until the full drop gate is implemented.
export async function postArenaMicroRoom(db,{room,dryRun=true,env=process.env}={}){
 if(typeof dryRun!=='boolean'||(!dryRun&&env.AJINE_CONFIRM_ARENA_MICRO_ROOM!=='YES'))throw Error('ARENA_MICRO_APPLY_DISABLED');
 const p=planArenaMicroRoom(room),s=p.edition;
 await db.query('BEGIN');
 try{
  if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  const {rows:ed}=await db.query(`SELECT e.*,a.album_id,a.manifest_id,a.first_copy_number AS room_first,a.last_copy_number AS room_last,a.campaign_ceiling,a.current_pool_size,a.release_type FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign WHERE e.id=$1 FOR UPDATE OF e`,[s.editionId]);
  const r=ed[0];
  if(ed.length!==1||r.album_id!==p.albumId||r.manifest_id!==p.manifestId||r.release_type!=='arena'||r.room_first!==p.first||r.room_last!==p.last||r.campaign_ceiling!==p.ceiling||r.current_pool_size!==room.capacity||r.edition_number!==s.editionNumber||r.edition_quantity!==s.quantity||r.first_copy_number!==s.firstCopy||r.last_copy_number!==s.lastCopy||r.backside_color!==s.backsideColor)throw Error('ARENA_MICRO_EDITION_MISMATCH');
  const inv=(await db.query('SELECT * FROM public."Micro_Inventory" WHERE album_edition=$1 FOR UPDATE',[s.editionId])).rows;
  if(inv.length>1)throw Error('ARENA_MICRO_INVENTORY_DUPLICATE');
  const stamp=new Date();
  let b=inv[0];
  if(!b){
   // New edition only. Never reconstruct or overwrite existing history.
   if(room.purchaseOrderId||p.otherCopies!==0||p.first!==s.firstCopy)throw Error('ARENA_MICRO_OPENING_REVIEW_REQUIRED');
   const counts=(await db.query(`SELECT (SELECT count(*)::int FROM public."Micro_Journal" WHERE album_edition=$1) AS journal,(SELECT count(*)::int FROM public."Micro_Ledger" WHERE album_edition=$1) AS ledger,(SELECT count(*)::int FROM public."Micro_Copy_Log" WHERE album_edition=$1) AS copies`,[s.editionId])).rows[0];
   if(!counts||Object.values(counts).some(n=>n!==0))throw Error('ARENA_MICRO_OPENING_HISTORY_CONFLICT');
   b={id:randomUUID(),edition_quantity:s.quantity,available_copies:s.quantity,reserved_copies:0,issued_copies:0,held_copies:0};
   await addEntry(db,s,{eventRef:'micro-v2:edition-opening:'+s.editionId,eventType:'opening_supply',sourceChannel:'edition',sourceReference:'Edition_Micro:'+s.editionId,quantity:s.quantity,postings:[['available',s.quantity,0,s.quantity],['edition_supply',0,s.quantity,s.quantity]]},stamp);
   await db.query('INSERT INTO public."Micro_Inventory"(id,album_edition,edition_quantity,available_copies,reserved_copies,issued_copies,held_copies,as_of) VALUES($1,$2,$3,$3,0,0,0,$4)',[b.id,s.editionId,s.quantity,stamp]);
  }
  await verifyBalances(db,s,b);
  if(room.purchaseOrderId){
   const replay=await issueStagedRoom(db,{room,p,s,b,stamp});
   await db.query(dryRun?'ROLLBACK':'COMMIT');
   return {albumId:p.albumId,editionId:s.editionId,roomCopies:p.ceiling,issued:p.issued,reserved:p.reserved,balanced:true,replayed:replay,rolledBack:dryRun,inventoryChanged:!dryRun&&!replay,minted:false,fromStagedReservation:true};
  }
  const prior=(await db.query('SELECT event_ref,copy_number,event_type,source_channel FROM public."Micro_Copy_Log" WHERE album_edition=$1 AND copy_number BETWEEN $2 AND $3 ORDER BY copy_number',[s.editionId,p.first,p.last])).rows;
  const replay=prior.length>0;
  if(replay){
   if(prior.length!==p.entries.length||prior.some((x,i)=>x.copy_number!==p.entries[i].copyNumber||x.event_ref!==p.entries[i].eventRef||x.event_type!==p.entries[i].eventType||x.source_channel!=='arena'))throw Error('ARENA_MICRO_COPY_LOG_CONFLICT');
   for(const a of p.entries)await checkExisting(db,s,a);
  }else{
   if(b.available_copies<p.ceiling)throw Error('ARENA_MICRO_INSUFFICIENT_AVAILABLE');
   for(const a of p.entries){
    b.available_copies--;b[a.account+'_copies']++;
    await addEntry(db,s,{...a,quantity:1,sourceChannel:'arena',postings:[[a.account,1,0,b[a.account+'_copies']],['available',0,1,b.available_copies]]},stamp);
   }
   const saved=(await db.query('UPDATE public."Micro_Inventory" SET available_copies=$2,issued_copies=$3,reserved_copies=$4,as_of=$5 WHERE id=$1 RETURNING *',[b.id,b.available_copies,b.issued_copies,b.reserved_copies,stamp])).rows;
   if(saved.length!==1||['available_copies','issued_copies','reserved_copies','held_copies','edition_quantity'].some(k=>saved[0][k]!==b[k]))throw Error('ARENA_MICRO_POST_READBACK_FAILED');
   const readback=(await db.query('SELECT event_ref,copy_number,event_type,source_channel FROM public."Micro_Copy_Log" WHERE album_edition=$1 AND copy_number BETWEEN $2 AND $3 ORDER BY copy_number',[s.editionId,p.first,p.last])).rows;
   if(readback.length!==p.entries.length||readback.some((x,i)=>x.copy_number!==p.entries[i].copyNumber||x.event_ref!==p.entries[i].eventRef||x.event_type!==p.entries[i].eventType||x.source_channel!=='arena'))throw Error('ARENA_MICRO_POST_READBACK_FAILED');
   for(const a of p.entries)await checkExisting(db,s,a);
   await verifyBalances(db,s,saved[0]);
  }
  await db.query(dryRun?'ROLLBACK':'COMMIT');
  return {albumId:p.albumId,editionId:s.editionId,roomCopies:p.ceiling,issued:p.issued,reserved:p.reserved,balanced:true,replayed:replay,rolledBack:dryRun,inventoryChanged:!dryRun&&!replay,minted:false};
 }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
}

