import {createMacroOriginalReadPorts} from './macroOriginalReadPorts.mjs';
import {createMacroAwardPostgresStore} from './macroAwardPostgresStore.mjs';
import {createMacroPersistentAward} from './macroPersistentAward.mjs';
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
 awardStore=createMacroAwardPostgresStore(),
 reservationPorts=createMacroReservationPostgresPorts(),
 handoffStore=createMacroHandoffPostgresStore(),
 readAssembly=readPersistedProductAssembly,
 readQueued=createMacroHandoffQueueReader(),
 workerOptions={}
}={}){
 for(const [name,port] of Object.entries({
  readVerifiedMicro:readPorts?.readVerifiedMicro,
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
 const executeAward=createMacroPersistentAward({store:awardStore});
 const executeOriginal=createOriginalMacroAssignment({
  readVerifiedMicro:readPorts.readVerifiedMicro,
  ensureOriginalDecision:executeAward,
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
