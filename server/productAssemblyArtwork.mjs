import {createHash} from 'node:crypto';
import {readCollection1SerialArtwork} from './macro/collection1ArtworkStorage.mjs';
import {readAssignedMacroArtwork} from './macro/macroReplacementProduct.mjs';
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
 const rootSerial=serial.startsWith(prefix);
 let stored;
 if(rootSerial){
  if(!/^\d{9}$/.test(serial.slice(prefix.length)))throw Error('PRODUCTION_COLLECTION1_SERIAL_REQUIRED');
  const sequence=Number(serial.slice(prefix.length));
  if(sequence<1)throw Error('INVALID_SERIAL');
  stored=await readArtwork(db,{releaseCode,sequence});
 }else{
  // Never accept an injected test reader for a production replacement.
  stored=await readAssignedMacroArtwork(db,{serial,releaseCode});
 }
 if(stored.cardSerialId!==serial||stored.characterCode!==m.characterCode.value||(rootSerial?stored.collectionCode!=='STREET-PHARAOHS':stored.rarityTier!==m.rarityTier.value))throw Error('STORED_ARTWORK_IDENTITY_MISMATCH');
 if(!Buffer.isBuffer(stored.frontBytes)||!Buffer.isBuffer(stored.backBytes)||!stored.frontBytes.length||!stored.backBytes.length||hash(stored.frontBytes)!==stored.frontSha256||hash(stored.backBytes)!==stored.backSha256) throw Error('STORED_ARTWORK_HASH_MISMATCH');
 if(stored.frontArtwork!==m.frontArtwork.value||stored.backArtwork!==m.backArtwork.value) throw Error('GATHERING_ARTWORK_MISMATCH');
 return {...identity,mystery:{assignmentRef:serial,releaseId:releaseCode,characterCode:m.characterCode.value,rarityTier:m.rarityTier.value,pairSha256:stored.pairSha256,frontBytes:stored.frontBytes,backBytes:stored.backBytes,frontSha256:stored.frontSha256,backSha256:stored.backSha256},artworkReady:true,inventoryChanged:false,deliveryAuthorized:false};
}

// Explicit mock-only boundary for the historical Sandbox batch. The normal
// assembly entry point above stays Collection 1 only and cannot use this path.
export async function assembleSandboxMockMysteryArtwork({board,readArtwork}={}){
 if(board?.mode!=='mock_sandbox_projection'||typeof readArtwork!=='function')throw Error('SANDBOX_MOCK_GATHERING_REQUIRED');
 const identity=board.identity;
 if(!['registrationId','albumId','copyNumber'].every(k=>typeof identity?.[k]==='string'&&identity[k].startsWith('MOCK-')))throw Error('SANDBOX_MOCK_IDENTITY_REQUIRED');
 const m=board.groups?.macroMystery;
 const keys=['assignmentRef','releaseId','characterCode','rarityTier','macroIntakeRarity','frontArtwork','backArtwork'];
 if(!keys.every(k=>m?.[k]?.status==='ready'&&typeof m[k].value==='string'&&m[k].value.trim()))throw Error('SANDBOX_MOCK_GATHERING_INCOMPLETE');
 const serial=m.assignmentRef.value,releaseCode=m.releaseId.value;
 const prefix='SANDBOX-PHARAOHS-'+releaseCode+'-';
 if(!/^SBX-0[1-5]-R1$/.test(releaseCode)||!serial.startsWith(prefix)||!/^\d{9}$/.test(serial.slice(prefix.length))||Number(serial.slice(-9))<1||m.macroIntakeRarity.value!=='Common')throw Error('SANDBOX_MOCK_SERIAL_REQUIRED');
 const stored=await readArtwork({releaseCode,serial});
 if(stored?.cardSerialId!==serial||stored.releaseCode!==releaseCode||stored.characterCode!==m.characterCode.value||
  stored.collectionCode!=='SANDBOX-PHARAOHS'||stored.collectionRarity!==m.rarityTier.value||stored.macroIntakeRarity!=='Common')throw Error('SANDBOX_MOCK_ARTWORK_IDENTITY_MISMATCH');
 if(!Buffer.isBuffer(stored.frontBytes)||!Buffer.isBuffer(stored.backBytes)||!stored.frontBytes.length||!stored.backBytes.length||
  hash(stored.frontBytes)!==stored.frontSha256||hash(stored.backBytes)!==stored.backSha256)throw Error('SANDBOX_MOCK_ARTWORK_HASH_MISMATCH');
 if(stored.frontArtwork!==m.frontArtwork.value||stored.backArtwork!==m.backArtwork.value)throw Error('SANDBOX_MOCK_GATHERING_ARTWORK_MISMATCH');
 const digest=hash(JSON.stringify([stored.collectionCode,stored.releaseCode,stored.characterCode,stored.collectionRarity,stored.frontArtwork,stored.backArtwork,stored.frontSha256,stored.backSha256]));
 if(stored.pairSha256!==digest)throw Error('SANDBOX_MOCK_PAIR_HASH_MISMATCH');
 return {mode:'MOCK_ONLY',...identity,mystery:{assignmentRef:serial,releaseId:releaseCode,characterCode:stored.characterCode,rarityTier:stored.collectionRarity,
  macroIntakeRarity:'Common',frontBytes:stored.frontBytes,backBytes:stored.backBytes,frontSha256:stored.frontSha256,backSha256:stored.backSha256,pairSha256:digest},
  artworkReady:true,inventoryChanged:false,deliveryAuthorized:false,minted:false};
}
