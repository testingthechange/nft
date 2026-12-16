import {createHash} from 'node:crypto';
import {readArenaMicroRoom} from './readArenaMicroRoom.mjs';
import {postArenaMicroRoom} from './arenaMicroRoomAccounting.mjs';

const poId=v=>/^arena-po-[a-f0-9]{64}$/.test(v??'');
const album=v=>/^ALBUM-BETA-share_[0-9]+$/.test(v??'');
const valid=v=>typeof v==='string'&&v.length>0;

// Consume the existing #585 receipt. No second reservation, printing or journal.
export function verifyArenaMacroReceipt(r,{albumId,purchaseOrderId,manifestId}={}){
 const fail=()=>{throw Error('ARENA_MACRO_HANDOFF_RECEIPT_INVALID');};
 if(!album(albumId)||!poId(purchaseOrderId)||r?.schema!=='arena.macro-po-receipt.v1'||r.albumId!==albumId||r.purchaseOrderId!==purchaseOrderId||!valid(r.manifestId)||(manifestId!==undefined&&r.manifestId!==manifestId)||
 r.roomDispatched!==false||r.microAllocated!==false||r.distributionAuthorized!==false||r.minted!==false||r.directusJournalAndLedgerVerified!==true)fail();
 const n=r.roomQuantity,sc=Math.floor(n*0.02),qty=n+sc;
 if(!Number.isSafeInteger(n)||n<1||n>100000||r.originalCount!==n-sc||r.secondChanceCount!==sc||r.macroQuantity!==qty||
 !Array.isArray(r.originals)||r.originals.length!==n-sc||!Array.isArray(r.secondChance)||r.secondChance.length!==sc||
 r.journal?.lines!==qty*2||r.journal.debits!==qty||r.journal.credits!==qty)fail();
 const orig='arena-macro-po:'+purchaseOrderId+':original:',second='second-chance-room:'+purchaseOrderId+':';
 if(r.originals.some((c,i)=>c?.requestId!==orig+i)||r.secondChance.some((p,i)=>!/^SC-[A-F0-9]{64}$/.test(p?.secondChanceSerial??'')||p.base?.requestId!==second+'base:'+i||p.bonus?.requestId!==second+'bonus:'+i||p.base.macroIntakeRarity!=='Common')||
 new Set(r.secondChance.map(p=>p.secondChanceSerial)).size!==sc)fail();
 const cards=[...r.originals,...r.secondChance.flatMap(p=>[p.base,p.bonus])];
 if(cards.some(c=>!['serial','rootSerial','requestId','transactionId','collectionCode','characterCode','releaseCode','rarityTier','macroIntakeRarity','frontArtwork','backArtwork'].every(k=>valid(c?.[k]))||
 !['pairSha256','frontSha256','backSha256'].every(k=>/^[a-f0-9]{64}$/.test(c?.[k]??''))))fail();
 for(const k of ['serial','rootSerial','requestId','transactionId'])if(new Set(cards.map(c=>c[k])).size!==qty)fail();
 return {schema:'arena.macro-po-handoff.v1',albumId,purchaseOrderId,manifestId:r.manifestId,macroReady:true,roomQuantity:n,originalCount:n-sc,secondChanceCount:sc,macroQuantity:qty,journal:{lines:qty*2,debits:qty,credits:qty},directusJournalAndLedgerVerified:true};
}

async function connect(env){
 if(!env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('ARENA_MACRO_DB_REQUIRED');
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:10000});
 await db.connect();return db;
}
export async function readArenaMacroReceipt(identity,{env=process.env,open=()=>connect(env)}={}){
 if(!album(identity?.albumId)||!poId(identity?.purchaseOrderId))throw Error('ARENA_MACRO_HANDOFF_IDENTITY_INVALID');
 const db=await open();
 try{
  await db.query('BEGIN READ ONLY');
  if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  const {rows}=await db.query('SELECT receipt FROM ajine_private.arena_macro_po_receipts WHERE album_id=$1 AND purchase_order_id=$2',[identity.albumId,identity.purchaseOrderId]);
  if(rows.length>1)throw Error('ARENA_MACRO_HANDOFF_RECEIPT_CONFLICT');
  if(!rows.length)return null;
  verifyArenaMacroReceipt(rows[0].receipt,identity);return rows[0].receipt;
 }finally{await db.end();}
}
// The schedule-token endpoint returns only counts, never unrevealed serials or artwork.
export async function readArenaMacroRoomReady(identity,options){
 const receipt=await readArenaMacroReceipt(identity,options);
 return receipt?verifyArenaMacroReceipt(receipt,identity):{schema:'arena.macro-po-handoff.v1',albumId:identity.albumId,purchaseOrderId:identity.purchaseOrderId,macroReady:false};
}

// The existing randomized copy allocation owns assignment, not this adapter.
// Match one already-printed product to each verified paid slot, deterministically
// across retries; the bonus and its Common base always remain together.
export function arenaMacroProductForRegistration(e,r){
 if(e?.verified!==true||e.source!=='commercial-postgres-readback'||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||!e.microEdition||
 !/^[1-9][0-9]*$/.test(e.registrationId??'')||!/^COPY-BETA-[1-9][0-9]*$/.test(e.copyNumber??'')||!e.arena)throw Error('ARENA_MACRO_HANDOFF_REGISTRATION_REQUIRED');
 const identity={albumId:e.albumId,purchaseOrderId:e.arena.purchaseOrderId,manifestId:e.arena.manifestId};
 const s=verifyArenaMacroReceipt(r,identity),slot=e.arena.slotNumber;
 if(s.roomQuantity!==e.arena.roomCapacity||s.roomQuantity!==e.arena.roomCeiling||!Number.isSafeInteger(slot)||slot<1||slot>s.roomQuantity)throw Error('ARENA_MACRO_HANDOFF_SLOT_MISMATCH');
 const products=[...r.originals.map(primary=>({primary,secondChance:null})),...r.secondChance.map(p=>({primary:p.base,secondChance:{secondChanceSerial:p.secondChanceSerial,bonus:p.bonus}}))];
 const key=p=>createHash('sha256').update(JSON.stringify([identity.purchaseOrderId,p.primary.serial])).digest('hex');
 const ordered=products.map(p=>({p,key:key(p)})).sort((a,b)=>a.key.localeCompare(b.key)||a.p.primary.serial.localeCompare(b.p.primary.serial));
 const product=ordered[slot-1].p,c=product.primary;
 return {purchaseOrderId:s.purchaseOrderId,registrationId:e.registrationId,albumId:e.albumId,copyNumber:e.copyNumber,confirmed:true,
 assignmentRef:c.serial,releaseId:c.releaseCode,characterCode:c.characterCode,rarityTier:c.rarityTier,frontArtwork:c.frontArtwork,backArtwork:c.backArtwork,primary:c,secondChance:product.secondChance,inventoryChanged:false,deliveryAuthorized:false};
}
export async function readArenaMacroProductForRegistration(e,options){
 const receipt=await readArenaMacroReceipt({albumId:e?.albumId,purchaseOrderId:e?.arena?.purchaseOrderId,manifestId:e?.arena?.manifestId},options);
 if(!receipt)throw Error('ARENA_MACRO_HANDOFF_RECEIPT_REQUIRED');
 return arenaMacroProductForRegistration(e,receipt);
}

// Resume the already-existing Micro posting only after commercial gathering has
// independently confirmed the assigned paid copies. No reservation side ledger.
export async function postReconciledArenaMicroRoom(db,source,albumId,{env=process.env,readRoom=readArenaMicroRoom,readMacro=readArenaMacroRoomReady,post=postArenaMicroRoom}={}){
 if(env.AJINE_CONFIRM_ARENA_MICRO_ROOM!=='YES')throw Error('ARENA_MICRO_APPLY_DISABLED');
 const room=await readRoom(source,albumId);
 const receipt=await readMacro({albumId,purchaseOrderId:room.purchaseOrderId,manifestId:room.manifestId},{env});
 if(room.albumId!==albumId||receipt?.macroReady!==true||receipt.albumId!==albumId||receipt.purchaseOrderId!==room.purchaseOrderId||receipt.manifestId!==room.manifestId||
 receipt.roomQuantity!==room.capacity||room.capacity!==room.ceiling||room.paidRows?.length!==room.capacity||receipt.directusJournalAndLedgerVerified!==true)throw Error('ARENA_MICRO_MACRO_PO_REQUIRED');
 const result=await post(db,{room,dryRun:false,env});
 if(result.balanced!==true||result.issued!==room.capacity||result.rolledBack!==false)throw Error('ARENA_MICRO_PO_POST_REQUIRED');
 return result;
}
