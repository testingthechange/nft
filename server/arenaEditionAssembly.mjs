import {readPostedMicroEdition} from './microEditionV2.mjs';
import {buildNftGatheringBoard} from './nftGatheringBoard.mjs';
// Edition-aware input boundary for the future reconciled Arena assignment worker.
// Does not authorize assembly from preview or producer claims, draw, deliver or mint.
export async function prepareArenaEditionGathering(e,{env=process.env,readPosted=readPostedMicroEdition}={}){
 if(e?.verified!==true||e.source!=='commercial-postgres-readback'||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||!e.arena||!e.microEdition)throw Error('ARENA_EDITION_REGISTRATION_REQUIRED');
 const s=await readPosted(e,{env});
 if(!s||s.copyNumber!==Number(e.copyNumber.slice('COPY-BETA-'.length))||s.editionId!==e.microEdition.editionId)throw Error('ARENA_EDITION_ACCOUNTING_REQUIRED');
 const verifiedRegistration={verified:true,microEdition:s,record:{registration_id:e.registrationId,album_id:e.albumId,album_copy_number:e.copyNumber,registered_owner_id:e.registeredOwnerId,purchase_transaction_id:e.purchaseTransactionId,registration_date:e.registrationDate}};
 return {verifiedRegistration,board:buildNftGatheringBoard({verifiedRegistration}),edition:s,mintAuthorized:false,deliveryAuthorized:false};
}
