// One historical, already-posted legacy dilution. This does NOT reconstruct
// unknown source-card serials or execute the newer serial exchange.
export const SANDBOX_REPAIR = Object.freeze({
 requestId:2, requestCode:'SANDBOX-DILUTION-001',
 eventId:'b6daa284-7b5f-2fd7-ece8-4508dbe53e09',
 collectionCode:'SANDBOX-PHARAOHS', sourceCollection:'STREET-PHARAOHS', quantity:100,
});
const expected=Object.freeze([
 ['SBX-01','Legendary',1],['SBX-02','Ultra Rare',4],
 ['SBX-03','Medium Rare',10],['SBX-04','Rare',25],['SBX-05','Uncommon',60],
]);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const image=(type,bytes)=>['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(type)&&Number.isSafeInteger(Number(bytes))&&Number(bytes)>0;
const serial=(prefix,n)=>prefix+'-'+String(n).padStart(9,'0');

export function planSandboxDilutionMetadata({request,batch,releases,journal,serialLogCount,submissionCount}={}){
 const s=SANDBOX_REPAIR;
 if(!request||Number(request.id)!==s.requestId||request.request_code!==s.requestCode||request.collection_code!==s.collectionCode||
  request.source_collection_code!==s.sourceCollection||request.edition_code!=='GLOBAL-MACRO-I'||request.rarity_tier!=='Common'||
  request.allocation_status!=='confirmed'||Number(request.requested_inventory_qty)!==s.quantity||Number(request.confirmed_inventory_qty)!==s.quantity||
  request.macro_transfer_ref!==s.eventId||!request.executed_at||request.scheduler_enabled!==false)throw Error('EXISTING_CONFIRMED_SANDBOX_REQUEST_REQUIRED');
 if(!batch||batch.event_id!==s.eventId||batch.collection_code!==s.collectionCode||Number(batch.quantity)!==s.quantity)throw Error('EXISTING_SANDBOX_BATCH_REQUIRED');
 if(Number(serialLogCount)!==0||Number(submissionCount)!==0)throw Error('EXISTING_SERIAL_LINEAGE_REQUIRES_REVIEW');
 if(!Array.isArray(journal)||journal.length!==7||
  journal.some(j=>j.accounting_scope!=='legacy_macro_supply'||j.event_type!=='DILUTION_CONFIRMED'||j.source_reference!==s.eventId)||
  journal.filter(j=>j.account_code==='DILUTION_SOURCE'&&j.collection_code===s.sourceCollection&&j.rarity_tier==='Common'&&Number(j.debit_units)===0&&Number(j.credit_units)===50).length!==2||
  new Set(journal.map(j=>j.release_ref)).size!==7||
  !expected.every(([character,rarity,qty])=>journal.filter(j=>j.account_code==='DILUTION_DESTINATION'&&j.collection_code===s.collectionCode&&j.character_code===character&&j.rarity_tier===rarity&&Number(j.debit_units)===qty&&Number(j.credit_units)===0).length===1))
  throw Error('LEGACY_JOURNAL_NOT_RECONCILED');

 if(!Array.isArray(releases)||releases.length!==expected.length||new Set(releases.map(r=>r.release_id)).size!==expected.length)throw Error('SANDBOX_RELEASE_SET_MISMATCH');
 return expected.map(([code,rarity,qty])=>{
  const r=releases.find(row=>row.character_code===code);
  if(!r||!uuid(r.release_id)||r.release_code!==code+'-R1'||r.collection_code!==s.collectionCode||r.collection_id!==request.master_collection||
   r.rarity_tier!==rarity||r.collection_rarity!==rarity||Number(r.quantity)!==qty||Number(r.lifetime_max_supply)!==qty||Number(r.supply_quantity)!==qty||
   Number(r.reserved_count)!==0||Number(r.confirmed_count)!==0||r.status!=='draft'||r.distribution_enabled!==false||r.collection_distribution_enabled!==false||
   !uuid(r.front_artwork)||!uuid(r.back_artwork)||!image(r.front_type,r.front_bytes)||!image(r.back_type,r.back_bytes)||
   !journal.some(j=>j.account_code==='DILUTION_DESTINATION'&&j.character_code===code&&j.release_ref===r.release_id))throw Error('SANDBOX_RELEASE_OR_ARTWORK_NOT_VERIFIED:'+code);
  if(r.release_artwork!==null&&r.release_artwork!==r.front_artwork)throw Error('EXISTING_ARTWORK_CONFLICT:'+code);
  const prefix=s.collectionCode+'-'+r.release_code;
  const first=serial(prefix,1),last=serial(prefix,qty);
  const old=[r.collection_serial_prefix,r.collection_serial_first,r.collection_serial_last,r.collection_serial_count];
  const rangeEmpty=old.every(v=>v===null);
  const rangeMatches=old[0]===prefix&&old[1]===first&&old[2]===last&&Number(old[3])===qty;
  if(!rangeEmpty&&!rangeMatches)throw Error('EXISTING_SERIAL_RANGE_CONFLICT:'+code);
  return {releaseId:r.release_id,releaseCode:r.release_code,characterCode:code,frontArtwork:r.front_artwork,backArtwork:r.back_artwork,
   prefix,first,last,quantity:qty,needsUpdate:r.release_artwork===null||rangeEmpty};
 });
}
