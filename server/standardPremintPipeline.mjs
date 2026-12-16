import {queueAlbumBackRegistration} from './albumBackAutomation.mjs';
import {verifyStandardRelease} from './nftBetaMetadataEndpoint.mjs';
import {readVerifiedBetaRegistration} from './pipeline1BetaNftRegistrationEvidence.mjs';
import {confirmStandardMacroRequest} from './standardConfirmedMacroRequest.mjs';
import {deliverStandardPermanentArtifact} from './standardPermanentArtifactDelivery.mjs';
import {registerStandardAssembly} from './standardAssemblyOrchestration.mjs';

// Dedicated NFT client. No mint or delivery authorization.
export async function runStandardPremintPipeline(db,{registrationId,env=process.env}={}){
 const development=env.AJINE_STANDARD_PREMINT_ENABLED==='true'&&env.AJINE_ALBUM_STANDARD_MINT_ENABLED==='false'&&env.AJINE_AMOY_MINT_ENABLED==='false';
 const live=env.AJINE_STANDARD_PERMANENT_METADATA_ENABLED==='true'&&env.AJINE_ALBUM_STANDARD_MINT_ENABLED==='true'&&env.AJINE_AMOY_MINT_ENABLED==='true'&&env.AJINE_BETA_MINT_ENDPOINT_ENABLED==='true'&&env.AJINE_BETA_MINT_DELIVERY_READY==='true';
 if(!development&&!live)throw Error('STANDARD_PREMINT_DISABLED');
 const verifiedRegistration=await receiveStandardRegistration(db,{registrationId,env,legacyOnly:development});
 if(live){
 const share=verifiedRegistration.record.album_id.slice('ALBUM-BETA-'.length);
 if(!await verifyStandardRelease(share,env,{registrationId:verifiedRegistration.record.registration_id}))throw Error('STANDARD_RELEASE_NOT_CONFIRMED');
 const evidence=await readVerifiedBetaRegistration({registrationId,env});
 if(evidence.arena)throw Error('STANDARD_RELEASE_NOT_CONFIRMED');
 if(evidence.microEdition){
  const back=await queueAlbumBackRegistration(String(registrationId),{env});
  if(back?.stored!==true||back.registrationMatched!==true)throw Error('STANDARD_ALBUM_BACK_DELIVERY_REQUIRED');
 }
 }
 const confirmedAssignment=await confirmStandardMacroRequest(db,{verifiedRegistration});
 const assembly=await registerStandardAssembly(db,{verifiedRegistration,confirmedAssignment});
 if(live){const delivery=await deliverStandardPermanentArtifact(db,{registrationId,env});if(delivery.delivered!==true)throw Error('PERMANENT_ARTIFACT_DELIVERY_REQUIRED');}
 return assembly;
}

export async function receiveStandardRegistration(db,{registrationId,env=process.env,legacyOnly=false}={}){
 const e=await readVerifiedBetaRegistration({registrationId,env});
 if(e.verified!==true||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||String(e.registrationId)!==String(registrationId))throw Error('STANDARD_EVIDENCE_REQUIRED');
 if(legacyOnly&&e.microEdition)throw Error('MICRO_V2_TEST_PATH_FORBIDDEN');
 const record={registration_id:String(e.registrationId),album_id:e.albumId,album_copy_number:e.copyNumber,registered_owner_id:e.registeredOwnerId,purchase_transaction_id:e.purchaseTransactionId,registration_date:e.registrationDate};
 const fields=Object.keys(record),values=Object.values(record);
 await db.query('BEGIN');
 try{
 await db.query('LOCK TABLE public."Abum_Registration" IN SHARE ROW EXCLUSIVE MODE');
 const rows=(await db.query('SELECT * FROM public."Abum_Registration" WHERE registration_id=$1',[record.registration_id])).rows;
 if(rows.length>1)throw Error('STANDARD_REGISTRATION_DUPLICATE');
 if(!rows.length)await db.query('INSERT INTO public."Abum_Registration" ('+fields.join(',')+',registration_status) VALUES ('+values.map((_,i)=>'$'+(i+1)).join(',')+",'verified')",values);
 const check=(await db.query('SELECT * FROM public."Abum_Registration" WHERE registration_id=$1',[record.registration_id])).rows;
 if(check.length!==1||check[0].registration_status!=='verified'||fields.some(k=>k==='registration_date'?new Date(check[0][k]).getTime()!==new Date(record[k]).getTime():String(check[0][k])!==String(record[k])))throw Error('STANDARD_REGISTRATION_READBACK_FAILED');
 await db.query('COMMIT');
 }catch(e){await db.query('ROLLBACK');throw e;}
 return {verified:true,record};
}

