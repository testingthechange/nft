// New serial-based contract. The historical Sandbox mock is not a live input.
const code=v=>typeof v==='string'&&/^[A-Z0-9][A-Z0-9-]{0,79}$/.test(v);
const text=v=>typeof v==='string'&&v.length>0;
export function buildSerialDilutionPlan({requestId,collectionCode,quantity,blueprint,sourceCards}={}){
 if(!Number.isSafeInteger(requestId)||requestId<1||!code(collectionCode)||collectionCode==='STREET-PHARAOHS'||!Number.isSafeInteger(quantity)||quantity<1||!Array.isArray(blueprint)||!blueprint.length||!Array.isArray(sourceCards)||sourceCards.length!==quantity)throw Error('INVALID_SERIAL_DILUTION_PLAN');
 const ordered=[...blueprint].sort((a,b)=>String(a.releaseCode).localeCompare(String(b.releaseCode)));
 const releases=new Set();let total=0;
 for(const r of ordered){
  if(!code(r.releaseCode)||!code(r.characterCode)||!text(r.rarityTier)||!Number.isSafeInteger(r.quantity)||r.quantity<1||releases.has(r.releaseCode)||!text(r.frontArtwork))throw Error('INVALID_DILUTION_BLUEPRINT');
  releases.add(r.releaseCode);total+=r.quantity;
 }
 if(total!==quantity)throw Error('DILUTION_BLUEPRINT_QUANTITY_MISMATCH');
 const seen=new Set();
 for(const c of sourceCards){
  if(c?.collectionCode!=='STREET-PHARAOHS'||c.rarityTier!=='Common'||!code(c.releaseCode)||!code(c.characterCode)||typeof c.cardSerialId!=='string'||!c.cardSerialId.startsWith('STREET-PHARAOHS-'+c.releaseCode+'-')||!/^[0-9]{9}$/.test(c.cardSerialId.slice(('STREET-PHARAOHS-'+c.releaseCode+'-').length))||Number(c.cardSerialId.slice(-9))<1||seen.has(c.cardSerialId))throw Error('INVALID_OR_REUSED_DILUTION_COMMON_SERIAL');
  seen.add(c.cardSerialId);
 }
 const pairs=[];let offset=0;
 for(const r of ordered)for(let n=1;n<=r.quantity;n++){
  const c=sourceCards[offset++];
  pairs.push(Object.freeze({requestId,sourceCollectionCode:c.collectionCode,sourceReleaseCode:c.releaseCode,sourceCharacterCode:c.characterCode,sourceSerial:c.cardSerialId,sourceRarity:'Common',destinationCollectionCode:collectionCode,destinationReleaseCode:r.releaseCode,destinationCharacterCode:r.characterCode,destinationSerial:collectionCode+'-'+r.releaseCode+'-'+String(n).padStart(9,'0'),destinationRarity:r.rarityTier,macroIntakeRarity:'Common'}));
 }
 if(new Set(pairs.map(p=>p.destinationSerial)).size!==quantity||offset!==quantity)throw Error('DILUTION_SERIAL_RECONCILIATION_FAILED');
 return {requestId,collectionCode,quantity,pairs,sourceUnits:quantity,returnedUnits:quantity,macroSupplyDelta:0,execute:false};
}
