import {createMacroOriginalReadPorts} from './macroOriginalReadPorts.mjs';
import {createArenaCombinedOutcomeReader} from './arenaCombinedOutcomeRead.mjs';
import {createMacroAwardPostgresStore} from './macroAwardPostgresStore.mjs';
import {createMacroReservationPostgresPorts} from './macroReservationPostgresPorts.mjs';
import {createOriginalMacroAssignment} from './macroOriginalAssignmentOrchestrator.mjs';
import {createMacroHandoffPostgresStore} from './macroHandoffPostgresStore.mjs';
import {createMacroHandoffProcessor} from './macroHandoffProcessor.mjs';
import {readPersistedProductAssembly} from './productAssemblyPersistedRead.mjs';
import {createMacroHandoffQueueReader,createMacroHandoffWorker} from './macroHandoffWorker.mjs';

// Composition root only, never starts itself. No public endpoint and no route.
// Each port keeps its own separately restricted DB identity and transaction.
// Macro edition distribution, policy approval and worker gates remain mandatory.
export function createMacroOriginalPipeline({
 readPorts=createMacroOriginalReadPorts(),
 readCombinedOutcome=createArenaCombinedOutcomeReader(),
 awardStore=createMacroAwardPostgresStore(),
 reservationPorts=createMacroReservationPostgresPorts(),
 handoffStore=createMacroHandoffPostgresStore(),
 readAssembly=readPersistedProductAssembly,
 readQueued=createMacroHandoffQueueReader(),
 workerOptions={}
}={}){
 for(const [name,port] of Object.entries({
  readVerifiedMicro:readPorts?.readVerifiedMicro,
  readCombinedOutcome,
  readEligibleInventory:readPorts?.readEligibleInventory,
  awardTransaction:awardStore?.transaction,
  readExistingReservation:reservationPorts?.readExistingReservation,
  reserveUnit:reservationPorts?.reserveUnit,
  confirmUnit:reservationPorts?.confirmUnit,
  withLockedHandoff:handoffStore?.withLockedHandoff,
  markCompleted:handoffStore?.markCompleted,
  readAssembly,
  readQueued
 })){if(typeof port!=='function')throw Error('MACRO_PIPELINE_PORT_REQUIRED:'+name);}
 // Original combined odds are decided upstream by ONE finalized album +
 // mystery allocation. Never run a new independent Macro draw here.
 // The decision must already be persisted by the authorized shared allocator.
 const readFinalizedCombinedDecision=async ({registrationId,source})=>{
  if(source!=='original_mystery')throw Error('ORIGINAL_ONLY_REQUIRED');
  const evidence=await readCombinedOutcome({registrationId});
  if(evidence?.evidenceVerified!==true||evidence.registrationId!==registrationId
   ||evidence.combinedOddsCertified!==true
   ||evidence.combinedOddsBasisPoints!==780
   ||evidence.assignmentAuthorized!==true
   ||evidence.rarityFinalized!==true)throw Error('COMBINED_ALBUM_ALLOCATION_NOT_CERTIFIED');
  const decision=await awardStore.transaction(tx=>tx.readDecision(registrationId,source));
  if(!decision||decision.registrationId!==registrationId||decision.albumId!==evidence.albumId||decision.copyNumber!==evidence.copyNumber||decision.won!==evidence.combinedWon||decision.source!=='original_mystery'
    ||decision.combinedOutcomeFinalized!==true
    ||decision.combinedOddsBasisPoints!==780
    ||decision.allocationSource!=='album_mystery_combined')
    throw Error('FINALIZED_COMBINED_ORIGINAL_OUTCOME_REQUIRED');
  return decision;
 };
 const executeOriginal=createOriginalMacroAssignment({
  readVerifiedMicro:readPorts.readVerifiedMicro,
  ensureOriginalDecision:readFinalizedCombinedDecision,
  readExistingReservation:reservationPorts.readExistingReservation,
  readEligibleInventory:readPorts.readEligibleInventory,
  reserveUnit:reservationPorts.reserveUnit,
  confirmUnit:reservationPorts.confirmUnit,
  readAssembly
 });
 const processHandoff=createMacroHandoffProcessor({store:handoffStore,executeOriginal,readAssembly});
 const worker=createMacroHandoffWorker({
  ...workerOptions,
  readQueued,
  processHandoff
 });
 return Object.freeze({executeOriginal,processHandoff,worker});
}
