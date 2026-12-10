import {deliverMysteryPreview} from '../server/mysteryPreviewReturn.mjs';
import {readVerifiedBetaRegistration} from '../server/pipeline1BetaNftRegistrationEvidence.mjs';
import {gatherRegisteredMysteryPreview} from '../server/mysteryCardPreviewRegistry.mjs';
const registrationId=process.argv[2];
if(!/^[1-9][0-9]*$/.test(registrationId??'')||process.env.MYSTERY_PREVIEW_WRITE!=='YES')throw Error('EXPLICIT_PREVIEW_AUTHORIZATION_REQUIRED');
const r=await readVerifiedBetaRegistration({registrationId});
if(r.verified!==true||String(r.registrationId)!==registrationId)throw Error('VERIFIED_REGISTRATION_REQUIRED');
const verifiedRegistration={verified:true,record:{registration_id:String(r.registrationId),album_id:r.albumId,album_copy_number:r.copyNumber}};
const board=await gatherRegisteredMysteryPreview({verifiedRegistration});
console.log(JSON.stringify(board.groups.albumRarity.mysteryCardPreview));

if(process.env.MYSTERY_PREVIEW_DELIVER==='YES')console.log(JSON.stringify(await deliverMysteryPreview(board)));
