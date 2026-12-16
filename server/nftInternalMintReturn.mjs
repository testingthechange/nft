import {assertArenaPermanentMintEnabled,readArenaPermanentPackage} from './arenaPermanentPackage.mjs';
import {readPostedMicroEdition,publicMicroEdition} from './microEditionV2.mjs';
import {verifyStandardRelease} from './nftBetaMetadataEndpoint.mjs';
import {readStandardPermanentMystery} from './standardPermanentMysteryMetadata.mjs';
import {gatherRegisteredMysteryPreview} from './mysteryCardPreviewRegistry.mjs';
import {deliverMysteryPreview} from './mysteryPreviewReturn.mjs';
import {mysteryPreviewRequired,prepareMysteryPreviewMetadata} from './mysteryPreviewMetadata.mjs';
// Internal orchestration only. No public route or automatic execution.
import {buildNftGatheringBoard} from './nftGatheringBoard.mjs';
import {assemblePipeline1OwnershipReturn} from './pipeline1ConsolidatedReturn.mjs';
import {executeInternalBetaMint} from './nftInternalBetaMint.mjs';
import {readCommercialPreprintRegistration} from './nftCommercialPreprintEvidence.mjs';
import {readVerifiedBetaMetadata} from './nftBetaMetadataReadback.mjs';
export async function prepareInternalMintReturn({verifiedRegistration,purchase,ownership,rules,metadataUri,authorization,verifiedEvidence}={}) {
 if(verifiedRegistration?.verified!==true) throw Error('REGISTRATION_NOT_VERIFIED');
 const registration=verifiedRegistration.record;
 // Independent commercial DB check occurs before any mint call.
 const commercial=await readCommercialPreprintRegistration(registration.registration_id);
 if(commercial.albumId!==registration.album_id||
    commercial.copyNumber!==registration.album_copy_number||
    commercial.registeredOwnerId!==registration.registered_owner_id||
    commercial.purchaseTransactionId!==registration.purchase_transaction_id||
    commercial.orderNumber!==purchase?.orderNumber||
    commercial.pricePaidCents!==purchase?.pricePaidCents||
    commercial.currency!==purchase?.currency||
    commercial.verified!==true)
   throw Error('PREPRINT_COMMERCIAL_REGISTRATION_MISMATCH');
 // Read and verify operator-allowlisted HTTPS or immutable IPFS metadata independently.
 const edition=await readPostedMicroEdition(commercial);
 // Modern Arena mint must independently verify the same delivered PO package,
 // including explicit presence/absence of Second Chance. Legacy stays unchanged.
 let arenaPackage=null;
 if(commercial.arena&&edition){
  assertArenaPermanentMintEnabled(commercial);
  arenaPackage=await readArenaPermanentPackage(commercial);
 }
 const historicalTest=commercial.registrationId==='35'&&commercial.albumId==='ALBUM-BETA-share_568240'&&commercial.copyNumber==='COPY-BETA-2';
 const standardPermanent=!arenaPackage&&!historicalTest&&process.env.AJINE_STANDARD_PERMANENT_METADATA_ENABLED==='true'&&await verifyStandardRelease(commercial.albumId.slice('ALBUM-BETA-'.length),process.env,{registrationId:commercial.registrationId});
 const permanentMode=!!arenaPackage||standardPermanent;
 if(edition&&!permanentMode)throw Error('MICRO_PERMANENT_MYSTERY_REQUIRED');
 const permanentMystery=arenaPackage?.mysteryCard??(standardPermanent?await readStandardPermanentMystery(commercial):null);
 if(permanentMode&&!permanentMystery)throw Error('PERMANENT_MYSTERY_NOT_VERIFIED');
 const expectedMystery=permanentMystery??(mysteryPreviewRequired(commercial.registrationId)?await prepareMysteryPreviewMetadata(commercial):null);
 const metadata=await readVerifiedBetaMetadata({metadataUri,expectedMystery,expectedEdition:publicMicroEdition(edition),...(arenaPackage?{expectedSecondChance:arenaPackage.secondChanceCard}:{}),identity:{
   registrationId:commercial.registrationId,albumId:commercial.albumId,
   copyNumber:commercial.copyNumber
 }});
 const board=buildNftGatheringBoard({verifiedRegistration});
 // Deliver before irreversible mint; receiver is idempotent and display requires minted custody.
 if(expectedMystery&&!permanentMode){const previewBoard=await gatherRegisteredMysteryPreview({verifiedRegistration});await deliverMysteryPreview(previewBoard);}
 // Until the rarity printers provide authoritative persisted assignments,
 // never reuse caller-supplied evidence booleans to bypass mint admission.
 const trustedEvidence=Object.freeze({
   source:'trusted-server-readback',
   registrationId:commercial.registrationId,albumId:commercial.albumId,copyNumber:commercial.copyNumber,
   registrationVerified:commercial.registrationVerified,
   paymentVerified:commercial.paymentRecordMatched,
   ownershipVerified:commercial.ownershipVerified,
   rarityPersisted:false,layerTwoPersisted:false,
   metadataVerified:metadata.verified,
   metadataUri:metadata.metadataUri,
   metadataRegistrationId:metadata.registrationId,
   metadataAlbumId:metadata.albumId,
   metadataCopyNumber:metadata.copyNumber
 });
 // Validate all return streams before any irreversible transaction.
 assemblePipeline1OwnershipReturn({registration,purchase,ownership,synthetic:true});
 const proof=await executeInternalBetaMint({board,rules,metadataUri,authorization,verifiedEvidence:trustedEvidence});
 const returnedBoard=buildNftGatheringBoard({verifiedRegistration,verifiedPolygon:proof});
 const p=returnedBoard.groups.polygon;
 const polygon={verified:true,chainId:80002,contractAddress:p.contractAddress.value,tokenId:p.tokenId.value,transactionHash:p.mintTransactionHash.value,verifiedWallet:p.verifiedWallet.value};
 const returnPackage=assemblePipeline1OwnershipReturn({registration,purchase,ownership,polygon,synthetic:false,registrationAuthorized:true,polygonProofVerified:true,rarityVerified:authorization.rarityVerified===true,layerTwoRarityVerified:authorization.layerTwoRarityVerified===true,betaCoreOnly:authorization.betaCoreOnly===true});
 if(returnPackage.releaseAuthorized!==true) throw Error('RETURN_RELEASE_HELD');
 return Object.freeze({board:returnedBoard,returnPackage,stored:false,delivered:false});
}

