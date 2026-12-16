// Generic, explicit operator-selected Arena share. No old fixture allowlist or copy cap.
const pos=n=>Number.isSafeInteger(n)&&n>0;
const editionKeys=['editionId','editionNumber','quantity','firstCopy','lastCopy','backsideColor'];
export function verifyArenaMintEditionTarget(e,row,{share,registrationId}={}){
 const s=e?.microEdition,a=e?.arena,copy=Number(row?.copy_number);
 if(!/^share_[0-9]+$/.test(share??'')||e?.verified!==true||e.source!=='commercial-postgres-readback'||
 e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||
 row?.share_id!==share||e.registrationId!==registrationId||e.albumId!=='ALBUM-BETA-'+share||e.copyNumber!=='COPY-BETA-'+copy||
 !pos(copy)||!s||!editionKeys.slice(0,-1).every(k=>pos(s[k]))||s.lastCopy-s.firstCopy+1!==s.quantity||
 copy<s.firstCopy||copy>s.lastCopy||!/^#[0-9a-f]{6}$/i.test(s.backsideColor??'')||
 !row.micro_edition_snapshot||editionKeys.some(k=>row.micro_edition_snapshot[k]!==s[k])||
 !a||!pos(a.slotNumber)||a.slotNumber!==Number(row.arena_slot_number)||!pos(a.roomCapacity)||!pos(a.roomCeiling)||
 a.slotNumber>a.roomCapacity||a.roomCapacity>a.roomCeiling||a.roomCeiling>s.quantity||
 typeof a.manifestId!=='string'||!a.manifestId||!/^arena-po-[a-f0-9]{64}$/.test(a.purchaseOrderId??'')||
 row.manifest_id!==a.manifestId||row.release_type!=='arena')throw Error('ARENA_MINT_EDITION_EVIDENCE_REQUIRED');
 return {albumId:e.albumId,copyNumber:e.copyNumber,edition:s,purchaseOrderId:a.purchaseOrderId};
}
