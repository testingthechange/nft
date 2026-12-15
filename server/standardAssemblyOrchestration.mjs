import {buildNftGatheringBoard} from './nftGatheringBoard.mjs';
import {storeProductAssembly} from './productAssemblyRegistry.mjs';

// Resume from an already committed assignment. Never draw or deduct again.
// Caller supplies a dedicated database client and authoritative verified inputs.
export async function registerStandardAssembly(db,{verifiedRegistration,confirmedAssignment,readArtwork}={}){
 const r=verifiedRegistration?.record;
 if(verifiedRegistration?.verified!==true||!r||confirmedAssignment?.confirmed!==true||
 confirmedAssignment.registrationId!==r.registration_id||
 confirmedAssignment.albumId!==r.album_id||
 confirmedAssignment.copyNumber!==r.album_copy_number)throw Error('STANDARD_CONFIRMED_IDENTITY_REQUIRED');
 const board=buildNftGatheringBoard({verifiedRegistration,verifiedMacroAssignment:confirmedAssignment});
 await db.query('BEGIN');
 try{
 const result=await storeProductAssembly(db,{board,readArtwork});
 if(result.registryVerified!==true||result.registrationId!==r.registration_id||result.assignmentRef!==confirmedAssignment.assignmentRef)throw Error('STANDARD_ASSEMBLY_READBACK_REQUIRED');
 await db.query('COMMIT');
 return {...result,mode:'standard',mintAuthorized:false,deliveryAuthorized:false};
 }catch(e){await db.query('ROLLBACK');throw e;}
}
