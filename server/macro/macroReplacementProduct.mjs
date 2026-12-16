import {createHash} from 'node:crypto';
import {collection1CardSerialId} from '../collections/collection1Serials.mjs';
import {readCollection1SerialArtwork} from './collection1ArtworkStorage.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const code=v=>typeof v==='string'&&/^[A-Z0-9][A-Z0-9-]{0,79}$/.test(v);
const serialFor=(c,r,n)=>c+'-'+r+'-'+String(n).padStart(9,'0');
const fileRef=id=>'directus-file:'+id;
const lookupSql=`SELECT l.*,r.allocation_status,r.collection_code AS request_collection,r.source_collection_code AS request_source,
 r.macro_transfer_ref,r.confirmed_inventory_qty,r.requested_inventory_qty
 FROM public."Dilution_Serial_Log" l JOIN public."AJINE_Macro_Allocation_Requests" r ON r.id=l.request_id`;
export function validateMacroProductSerial({collectionCode,releaseCode,serial}={}){
 if(!code(collectionCode)||!code(releaseCode)||typeof serial!=='string')throw Error('MACRO_PRODUCT_SERIAL_INVALID');
 const n=Number(serial.slice(-9));
 if(!Number.isSafeInteger(n)||n<1||n>999999999||serial!==serialFor(collectionCode,releaseCode,n))throw Error('MACRO_PRODUCT_SERIAL_INVALID');
 return n;
}
function validateMapping(l,root){
 if(!l||l.allocation_status!=='confirmed'||l.request_collection!==l.destination_collection||l.request_source!=='STREET-PHARAOHS'||
  String(l.macro_transfer_ref)!==String(l.transaction_ref)||Number(l.confirmed_inventory_qty)<1||Number(l.confirmed_inventory_qty)!==Number(l.requested_inventory_qty)||
  l.source_collection!=='STREET-PHARAOHS'||l.source_rarity!=='Common'||l.macro_intake_rarity!=='Common'||l.destination_collection==='STREET-PHARAOHS'||
  !code(l.source_character)||!code(l.destination_character)||!l.destination_rarity)throw Error('MACRO_REPLACEMENT_LINEAGE_NOT_CONFIRMED');
 validateMacroProductSerial({collectionCode:l.source_collection,releaseCode:l.source_release,serial:l.source_serial});
 validateMacroProductSerial({collectionCode:l.destination_collection,releaseCode:l.destination_release,serial:l.destination_serial});
 if(root&&(root.collectionCode!==l.source_collection||root.releaseCode!==l.source_release||root.characterCode!==l.source_character||root.rarityTier!==l.source_rarity||root.cardSerialId!==l.source_serial))throw Error('MACRO_REPLACEMENT_ROOT_MISMATCH');
 return {collectionCode:l.destination_collection,releaseCode:l.destination_release,characterCode:l.destination_character,rarityTier:l.destination_rarity,cardSerialId:l.destination_serial,macroIntakeRarity:'Common'};
}

export function dilutionPairDigest({collectionCode,releaseCode,characterCode,rarityTier,frontArtwork,backArtwork,frontSha256,backSha256}){
 return hash(JSON.stringify([collectionCode,releaseCode,characterCode,rarityTier,frontArtwork,backArtwork,frontSha256,backSha256]));
}
async function readReplacementArtwork(db,l,product){
 const rows=(await db.query(`SELECT collection_code,release_code,character_code,rarity_tier,front_artwork::text,back_artwork::text,front_bytes,back_bytes,front_sha256,back_sha256,pair_sha256
 FROM ajine_private.dilution_artwork_snapshots WHERE request_id=$1 AND release_code=$2`,[l.request_id,product.releaseCode])).rows;
 const a=rows[0];
 if(rows.length!==1||a.collection_code!==product.collectionCode||a.release_code!==product.releaseCode||a.character_code!==product.characterCode||a.rarity_tier!==product.rarityTier||
  !Buffer.isBuffer(a.front_bytes)||!Buffer.isBuffer(a.back_bytes)||!a.front_bytes.length||!a.back_bytes.length||hash(a.front_bytes)!==a.front_sha256||hash(a.back_bytes)!==a.back_sha256)throw Error('MACRO_REPLACEMENT_ARTWORK_NOT_VERIFIED');
 const result={...product,frontArtwork:fileRef(a.front_artwork),backArtwork:fileRef(a.back_artwork),frontBytes:a.front_bytes,backBytes:a.back_bytes,frontSha256:a.front_sha256,backSha256:a.back_sha256,pairSha256:a.pair_sha256};
 if(dilutionPairDigest(result)!==result.pairSha256)throw Error('MACRO_REPLACEMENT_PAIR_HASH_MISMATCH');
 return result;
}
// Select a physical root once using the existing selector. The replacement is
// a one-to-one identity overlay, never another entry in the selection pool.
export async function resolveMacroProductForRoot(db,root){
 if(root?.collectionCode!=='STREET-PHARAOHS'||root.selectionOnly!==true||!code(root.characterCode))throw Error('MACRO_ROOT_REQUIRED');
 const sequence=validateMacroProductSerial({collectionCode:root.collectionCode,releaseCode:root.releaseCode,serial:root.cardSerialId});
 if(collection1CardSerialId({releaseCode:root.releaseCode,sequence})!==root.cardSerialId)throw Error('MACRO_ROOT_SERIAL_INVALID');
 const rows=(await db.query(lookupSql+' WHERE l.source_serial=$1',[root.cardSerialId])).rows;
 if(rows.length>1)throw Error('MACRO_REPLACEMENT_AMBIGUOUS');
 if(rows.length){
  const product=validateMapping(rows[0],root),artwork=await readReplacementArtwork(db,rows[0],product);
  return {root,product,artwork,replaced:true};
 }
 const artwork=await readCollection1SerialArtwork(db,{releaseCode:root.releaseCode,sequence});
 if(artwork.cardSerialId!==root.cardSerialId||artwork.characterCode!==root.characterCode||artwork.collectionCode!==root.collectionCode||!artwork.frontArtwork||!artwork.backArtwork)throw Error('MACRO_ROOT_ARTWORK_MISMATCH');
 return {root,product:{...root,macroIntakeRarity:root.rarityTier},artwork,replaced:false};
}
// Read the already assigned serial for Assembly/delivery; no draw or mutation.
export async function readAssignedMacroArtwork(db,{serial,releaseCode}={}){
 if(typeof serial!=='string'||!code(releaseCode))throw Error('MACRO_PRODUCT_SERIAL_INVALID');
 if(serial.startsWith('STREET-PHARAOHS-')){
  const sequence=validateMacroProductSerial({collectionCode:'STREET-PHARAOHS',releaseCode,serial});
  return readCollection1SerialArtwork(db,{releaseCode,sequence});
 }
 const rows=(await db.query(lookupSql+" WHERE l.destination_serial=$1 AND EXISTS(SELECT 1 FROM ajine_private.collection1_inventory_journal j WHERE j.card_serial_id=l.source_serial AND j.event_type='PRINT_CONFIRMED' AND j.account_code='INVENTORY_ASSET')",[serial])).rows;
 if(rows.length!==1)throw Error('MACRO_REPLACEMENT_NOT_ASSIGNED');
 const product=validateMapping(rows[0]);
 if(product.releaseCode!==releaseCode||product.cardSerialId!==serial)throw Error('MACRO_REPLACEMENT_SERIAL_MISMATCH');
 return readReplacementArtwork(db,rows[0],product);
}
