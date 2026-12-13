import test from 'node:test';
import assert from 'node:assert/strict';
import {startVerifiedMacroOriginalWorker} from '../server/macroVerifiedStartup.mjs';

const enabledEnv={
 AJINE_MACRO_HANDOFF_WORKER_ENABLED:'true',
 AJINE_MACRO_ORIGINAL_EXECUTION_ENABLED:'YES',
 AJINE_MACRO_ORIGINAL_STARTUP_APPROVED:'YES'
};
const dbGood={status:'database_prerequisites_present',blockers:[]};
const credentialsGood={status:'credential_and_policy_checks_passed',blockers:[],policy:{status:'configured'}};
test('startup defaults to disabled without any audits or connection attempts',async()=>{
 let calls=0;
 const result=await startVerifiedMacroOriginalWorker({env:{},
  auditDatabase:async()=>{calls++;throw Error('UNEXPECTED');},
  auditCredentials:async()=>{calls++;throw Error('UNEXPECTED');},
  pipelineFactory:()=>{calls++;throw Error('UNEXPECTED');}});
 assert.deepEqual(result,{status:'disabled',workerStarted:false});
 assert.equal(calls,0);
});
test('requires all three explicit gates',async()=>{
 for(const key of Object.keys(enabledEnv)){
  const env={...enabledEnv};delete env[key];
  const result=await startVerifiedMacroOriginalWorker({env});
  assert.equal(result.status,'disabled');
 }
});
test('blocks disabled edition or missing database requirements before constructing worker',async()=>{
 let ready=0;
 const result=await startVerifiedMacroOriginalWorker({env:enabledEnv,
  auditDatabase:async()=>({status:'blocked',blockers:['DISTRIBUTION_DISABLED']}),
  auditCredentials:async()=>{ready++;return credentialsGood;},
  pipelineFactory:()=>{ready++;throw Error('SHOULD_NOT_RUN');}});
 assert.deepEqual(result,{status:'held_database',workerStarted:false});
 assert.equal(ready,0);
});
test('blocks unapproved original policy even when database checks pass',async()=>{
 let started=false;
 const result=await startVerifiedMacroOriginalWorker({env:enabledEnv,
  auditDatabase:async()=>dbGood,
  auditCredentials:async()=>({...credentialsGood,policy:{status:'no_original_policy'}}),
  pipelineFactory:()=>{started=true;}});
 assert.equal(result.status,'held_credentials_or_policy');
 assert.equal(started,false);
});
test('only starts when database, scoped identities and policy are approved',async()=>{
 let started=0;
 const result=await startVerifiedMacroOriginalWorker({env:enabledEnv,
  auditDatabase:async()=>dbGood,
  auditCredentials:async()=>credentialsGood,
  pipelineFactory:()=>({worker:{start:()=>{started++;return {status:'started'};}}})});
 assert.deepEqual(result,{status:'started',workerStarted:true});
 assert.equal(started,1);
});
