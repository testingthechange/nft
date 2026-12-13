import {drawMacroAward} from './macroAwardDraw.mjs';

// Internal orchestration only. Store must provide a single atomic transaction,
// registration lock, verified identity and trusted policy. No live store supplied.
export function createMacroPersistentAward({store}={}){
 if(typeof store?.transaction!=='function')throw Error('AUTHORITATIVE_STORE_REQUIRED');
 return async function execute({registrationId,source}={}){
  if(typeof registrationId!=='string'||!registrationId.trim()||!['original_mystery','second_chance'].includes(source))throw Error('INVALID_AWARD_REQUEST');
  return store.transaction(async tx=>{
   await tx.lockRegistration(registrationId);
   const identity=await tx.readVerifiedRegistration(registrationId);
   if(identity?.registrationId!==registrationId||identity.verifiedRegistration!==true||!identity.albumId||!identity.copyNumber)throw Error('VERIFIED_REGISTRATION_REQUIRED');
   const existing=await tx.readDecision(registrationId,source);
   if(existing){
    if(existing.registrationId!==registrationId||existing.source!==source||existing.albumId!==identity.albumId||existing.copyNumber!==identity.copyNumber)throw Error('AWARD_IDENTITY_MISMATCH');
    return existing;
   }
   if(await tx.distributionEnabled()!==true)throw Error('MACRO_EDITION_NOT_ACTIVE');
   let original=null;
   if(source==='second_chance'){
    original=await tx.readDecision(registrationId,'original_mystery');
    if(original?.won!==false||original.registrationId!==registrationId||original.source!=='original_mystery'||original.albumId!==identity.albumId||original.copyNumber!==identity.copyNumber||!original.decisionId)throw Error('ORIGINAL_LOSS_REQUIRED');
   }
   const policy=await tx.readApprovedPolicy(source);
   const result=drawMacroAward({source,policy,originalWon:original?.won});
   return tx.insertDecision({registrationId,albumId:identity.albumId,copyNumber:identity.copyNumber,source,won:result.won,rarityTier:result.rarityTier,policyVersion:result.policyVersion,originalDecisionId:original?.decisionId??null});
  });
 };
}
