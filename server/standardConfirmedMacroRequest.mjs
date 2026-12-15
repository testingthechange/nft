import {collection1CardSerialId} from './collections/collection1Serials.mjs';
import {selectAvailableCollection1Candidate} from './macro/collection1AvailableSelector.mjs';
import {readCollection1SerialArtwork} from './macro/collection1ArtworkStorage.mjs';
import {recordCollection1MacroPrint} from './macro/collection1JournalWriter.mjs';

// Dedicated client; candidate selection belongs to Macro, not Standard.
export async function confirmStandardMacroRequest(db,{verifiedRegistration,selectCandidate=selectAvailableCollection1Candidate}={}){
 const r=verifiedRegistration?.record;
 if(verifiedRegistration?.verified!==true||!r||![r.registration_id,r.album_id,r.album_copy_number].every(v=>typeof v==='string'&&v.length)||typeof selectCandidate!=='function')throw Error('STANDARD_REQUEST_INVALID');
 const identity={registrationId:r.registration_id,albumId:r.album_id,copyNumber:r.album_copy_number};
 const requestId=JSON.stringify(['standard-mystery',identity.registrationId,identity.albumId,identity.copyNumber]);
 await db.query('BEGIN');
 try{
 await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
 const reg=(await db.query('SELECT album_id,album_copy_number FROM public."Abum_Registration" WHERE registration_id=$1 AND registration_status=$2',[identity.registrationId,'verified'])).rows;
 if(reg.length!==1||reg[0].album_id!==identity.albumId||reg[0].album_copy_number!==identity.copyNumber)throw Error('STANDARD_REGISTRATION_MISMATCH');
 const prior=(await db.query("SELECT release_code,character_code,rarity_tier,card_serial_id FROM ajine_private.collection1_inventory_journal WHERE event_key=$1 AND account_code='INVENTORY_ASSET'",['macro-print:'+requestId])).rows;
 if(prior.length>1)throw Error('STANDARD_ASSIGNMENT_AMBIGUOUS');
 const p=prior[0];
 if(!p){
  const existing=(await db.query('SELECT assignment_ref FROM public."Mystery_Card_Preview_Registry" WHERE registration_id=$1',[identity.registrationId])).rows;
  if(existing.length)throw Error('STANDARD_EXISTING_ASSIGNMENT_RECONCILIATION_REQUIRED');
 }
 const candidate=p?{collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:p.release_code,characterCode:p.character_code,rarityTier:p.rarity_tier,cardSerialId:p.card_serial_id}:await selectCandidate({db,requestId,quantity:1});
 if(candidate?.collectionCode!=='STREET-PHARAOHS'||candidate.selectionOnly!==true)throw Error('STANDARD_MACRO_CANDIDATE_REQUIRED');
 const prefix='STREET-PHARAOHS-'+candidate.releaseCode+'-';
 const serial=candidate.cardSerialId;
 if(typeof serial!=='string'||!serial.startsWith(prefix)||!/^[0-9]{9}$/.test(serial.slice(prefix.length)))throw Error('STANDARD_SERIAL_INVALID');
 const sequence=Number(serial.slice(prefix.length));
 if(collection1CardSerialId({releaseCode:candidate.releaseCode,sequence})!==serial)throw Error('STANDARD_SERIAL_INVALID');
 if(!p&&(await db.query("SELECT 1 FROM ajine_private.collection1_inventory_journal WHERE card_serial_id=$1 AND event_type='PRINT_CONFIRMED'",[serial])).rows.length)throw Error('STANDARD_SERIAL_ALREADY_PRINTED');
 const artwork=await readCollection1SerialArtwork(db,{releaseCode:candidate.releaseCode,sequence});
 if(artwork.cardSerialId!==serial||artwork.characterCode!==candidate.characterCode||artwork.collectionCode!==candidate.collectionCode||!artwork.frontArtwork||!artwork.backArtwork)throw Error('STANDARD_ARTWORK_MISMATCH');
 const receipt=await recordCollection1MacroPrint(db,{requestId,candidate});
 if(!receipt.recorded||receipt.cardSerialId!==serial)throw Error('STANDARD_PRINT_UNCONFIRMED');
 await db.query('COMMIT');
 return {...identity,confirmed:true,assignmentRef:serial,releaseId:candidate.releaseCode,characterCode:candidate.characterCode,rarityTier:candidate.rarityTier,frontArtwork:artwork.frontArtwork,backArtwork:artwork.backArtwork,replayed:receipt.replayed};
 }catch(e){await db.query('ROLLBACK');throw e;}
}
