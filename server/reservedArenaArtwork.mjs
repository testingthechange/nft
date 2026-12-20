// Copy #55 and every later reserved paid claim use their sealed, issued identity.
// This module never invokes inventory selection, printing, payment, or mint.
import {readReservedArenaIssued} from './reservedArenaIssuedEvidence.mjs';
export async function assembleReservedArenaArtwork(db,{registrationId,env=process.env,verify,readIssued=readReservedArenaIssued,receive,resolve,assemble,albumBack,project,image}={}){
 const id=String(registrationId??'');
 if(!/^[1-9][0-9]*$/.test(id))throw Error('RESERVED_ARTWORK_REGISTRATION_REQUIRED');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 verify??=(await import('./pipeline1BetaNftRegistrationEvidence.mjs')).readVerifiedBetaRegistration;
 receive??=(await import('./standardPremintPipeline.mjs')).receiveStandardRegistration;
 resolve??=(await import('./macro/macroReplacementProduct.mjs')).resolveMacroProductForRoot;
 assemble??=(await import('./standardAssemblyOrchestration.mjs')).registerStandardAssembly;
 albumBack??=(await import('./albumBackAutomation.mjs')).queueAlbumBackRegistration;
 if(!project||!image){const m=await import('./permanentArtifactProjection.mjs');project??=m.persistPermanentArtifactProjection;image??=m.permanentArtifactImage;}
 const e=await verify({registrationId:id,env});
 if(e.registrationId!==id)throw Error('RESERVED_ARTWORK_REGISTRATION_MISMATCH');
 const proof=await readIssued(db,e);
 const {product,artwork:a}=await resolve(db,proof.root);
 if(a.cardSerialId!==product.cardSerialId||a.characterCode!==product.characterCode||(a.releaseCode!==undefined&&a.releaseCode!==product.releaseCode))throw Error('RESERVED_ARTWORK_SERIAL_MISMATCH');
 const registration=await receive(db,{registrationId:id,env});
 const assignment={confirmed:true,registrationId:id,albumId:e.albumId,copyNumber:e.copyNumber,assignmentRef:product.cardSerialId,
  releaseId:product.releaseCode,characterCode:product.characterCode,rarityTier:product.rarityTier,frontArtwork:a.frontArtwork,backArtwork:a.backArtwork};
 const result=await assemble(db,{verifiedRegistration:registration,confirmedAssignment:assignment});
 if(result.registryVerified!==true||result.registrationId!==id||result.assignmentRef!==product.cardSerialId)throw Error('RESERVED_ARTWORK_ASSEMBLY_REQUIRED');
 const back=await albumBack(id,{env});
 if(back.stored!==true||back.registrationMatched!==true)throw Error('RESERVED_ARTWORK_ALBUM_BACK_REQUIRED');
 const payload={schemaVersion:'ajine.permanent-mystery-artifact.v1',registration_id:id,album_id:e.albumId,copy_number:e.copyNumber,serial:product.cardSerialId,
  ...(product.collectionCode==='STREET-PHARAOHS'?{}:{collection_code:product.collectionCode,release_code:product.releaseCode}),artwork_sha256:a.pairSha256,
  front:image(a.frontBytes,a.frontSha256),back:image(a.backBytes,a.backSha256),assigned:true,finalized:true};
 const delivered=await project(payload,{env});
 if(delivered.delivered!==true||delivered.registrationId!==id||delivered.serial!==product.cardSerialId)throw Error('RESERVED_ARTWORK_DELIVERY_REQUIRED');
 return {registrationId:id,copyNumber:e.copyNumber,albumBack:true,mysteryFront:true,mysteryBack:true,inventoryChanged:false,mintAuthorized:false};
}
