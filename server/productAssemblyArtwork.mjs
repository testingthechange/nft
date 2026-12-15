import {createHash} from 'node:crypto';
import {readCollection1SerialArtwork} from './macro/collection1ArtworkStorage.mjs';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

// Read-only assembly adapter. Never selects another card or binds new artwork.
export async function assembleStoredMysteryArtwork(db, {board, readArtwork=readCollection1SerialArtwork}={}) {
 if(board?.mode !== 'verified_projection') throw Error('VERIFIED_GATHERING_REQUIRED');
 const m=board.groups?.macroMystery;
 const keys=['assignmentRef','releaseId','characterCode','rarityTier','frontArtwork','backArtwork'];
 if(!keys.every(k=>m?.[k]?.status==='ready' && typeof m[k].value==='string' && m[k].value.trim())) throw Error('GATHERING_MYSTERY_INCOMPLETE');
 const identity=board.identity;
 if(!['registrationId','albumId','copyNumber'].every(k=>typeof identity?.[k]==='string' && identity[k].trim())) throw Error('ASSEMBLY_IDENTITY_REQUIRED');
 const serial=m.assignmentRef.value;
 const releaseCode=m.releaseId.value;
 const prefix='STREET-PHARAOHS-'+releaseCode+'-';
 if(!serial.startsWith(prefix)||!/^\d{9}$/.test(serial.slice(prefix.length))) throw Error('PRODUCTION_COLLECTION1_SERIAL_REQUIRED');
 const sequence=Number(serial.slice(prefix.length));
 if(sequence<1) throw Error('INVALID_SERIAL');
 const stored=await readArtwork(db,{releaseCode,sequence});
 if(stored.cardSerialId!==serial||stored.characterCode!==m.characterCode.value||stored.collectionCode!=='STREET-PHARAOHS') throw Error('STORED_ARTWORK_IDENTITY_MISMATCH');
 if(!Buffer.isBuffer(stored.frontBytes)||!Buffer.isBuffer(stored.backBytes)||!stored.frontBytes.length||!stored.backBytes.length||hash(stored.frontBytes)!==stored.frontSha256||hash(stored.backBytes)!==stored.backSha256) throw Error('STORED_ARTWORK_HASH_MISMATCH');
 if(stored.frontArtwork!==m.frontArtwork.value||stored.backArtwork!==m.backArtwork.value) throw Error('GATHERING_ARTWORK_MISMATCH');
 return {...identity,mystery:{assignmentRef:serial,releaseId:releaseCode,characterCode:m.characterCode.value,rarityTier:m.rarityTier.value,pairSha256:stored.pairSha256,frontBytes:stored.frontBytes,backBytes:stored.backBytes,frontSha256:stored.frontSha256,backSha256:stored.backSha256},artworkReady:true,inventoryChanged:false,deliveryAuthorized:false};
}
