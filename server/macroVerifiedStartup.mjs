import {auditMacroOriginalExecution} from './macroOriginalExecutionAudit.mjs';
import {auditMacroExecutorCredentials} from './macroExecutorCredentialAudit.mjs';
import {createMacroOriginalPipeline} from './macroOriginalPipeline.mjs';

// An opt-in startup boundary. A credential check is NEVER sufficient to start:
// both explicit runtime gates, approved policy and live edition are required.
// Runtime remains disabled by default. No public endpoints, no secret logging.
export async function startVerifiedMacroOriginalWorker({
 env=process.env,
 auditDatabase=()=>auditMacroOriginalExecution(),
 auditCredentials=()=>auditMacroExecutorCredentials(),
 pipelineFactory=()=>createMacroOriginalPipeline(),
 log=()=>{}
}={}){
 if(env.AJINE_MACRO_HANDOFF_WORKER_ENABLED!=='true'
  ||env.AJINE_MACRO_ORIGINAL_EXECUTION_ENABLED!=='YES'
  ||env.AJINE_MACRO_ORIGINAL_STARTUP_APPROVED!=='YES'){
  return {status:'disabled',workerStarted:false};
 }
 const database=await auditDatabase();
 if(database?.status!=='database_prerequisites_present'||database.blockers?.length){
  return {status:'held_database',workerStarted:false};
 }
 const credentials=await auditCredentials();
 if(credentials?.status!=='credential_and_policy_checks_passed'
   ||credentials.blockers?.length||credentials.policy?.status!=='configured'){
  return {status:'held_credentials_or_policy',workerStarted:false};
 }
 const pipeline=pipelineFactory();
 if(typeof pipeline?.worker?.start!=='function')throw Error('MACRO_STARTUP_WORKER_REQUIRED');
 const started=pipeline.worker.start();
 if(started?.status!=='started'&&started?.status!=='already_started')return {status:'held_worker',workerStarted:false};
 log('MACRO_ORIGINAL_WORKER_STARTED');
 return {status:'started',workerStarted:true};
}
