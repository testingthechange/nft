import {buildNftGatheringBoard} from './nftGatheringBoard.mjs';

// Standard-only bridge: call the injected, authorized Macro assignment service
// for EACH verified album registration. No draw, policy, inventory or NFT writes
// are owned by this module. In particular, never use post-mint handoffs here.
const valid=x=>typeof x==='string'&&x.trim().length>0;
export function createStandardGatheringMacroBridge({requestMacro}={}){
 if(typeof requestMacro!=='function')throw Error('STANDARD_MACRO_REQUEST_PORT_REQUIRED');
 return async function attachStandardMystery({verifiedRegistration}={}){
  const record=verifiedRegistration?.record;
  if(verifiedRegistration?.verified!==true
   ||![record?.registration_id,record?.album_id,record?.album_copy_number].every(valid))
   throw Error('VERIFIED_STANDARD_REGISTRATION_REQUIRED');
  // One registration/copy identity per request. The controller can call this
  // once per item for multi-quantity Standard orders.
  const request={registrationId:record.registration_id,albumId:record.album_id,
   copyNumber:record.album_copy_number};
  const purchaseOrder=Object.freeze({...request,quantity:1,requestId:JSON.stringify(['standard-mystery',request.registrationId,request.albumId,request.copyNumber])});
  const assigned=await requestMacro(purchaseOrder);
  if(assigned?.confirmed!==true
   ||assigned.registrationId!==request.registrationId
   ||assigned.albumId!==request.albumId
   ||assigned.copyNumber!==request.copyNumber)
   throw Error('STANDARD_MACRO_CONFIRMATION_REQUIRED');
  const board=buildNftGatheringBoard({verifiedRegistration,
   verifiedMacroAssignment:assigned});
  if(Object.values(board.groups.macroMystery).some(field=>field.status!=='ready'))
   throw Error('STANDARD_MACRO_GATHERING_INCOMPLETE');
  return Object.freeze({
   schemaVersion:'ajine.standard-macro-gathering.v1',
   registrationId:request.registrationId,
   albumId:request.albumId,
   copyNumber:request.copyNumber,
   board,
   readyForDownstreamValidation:true,
   nftPushed:false,
   inventoryChangedByBridge:false
  });
 };
}
