import {auditMacroOriginalExecution} from '../server/macroOriginalExecutionAudit.mjs';
import {auditMacroExecutorCredentials} from '../server/macroExecutorCredentialAudit.mjs';

// Operator-only, read-only combined preflight. Does not activate worker or supply.
async function main(){
 const database=await auditMacroOriginalExecution();
 const scoped=await auditMacroExecutorCredentials();
 const ready=database.status==='database_prerequisites_present'
  &&scoped.status==='credential_and_policy_checks_passed';
 const result={ready,activationAuthorized:false,inventoryChanged:false,
  database:{status:database.status,blockers:database.blockers,queued:database.queued,confirmed:database.confirmed},
  scoped:{status:scoped.status,identities:scoped.identities,policy:scoped.policy,blockers:scoped.blockers}};
 console.log(JSON.stringify(result));
 if(!ready)process.exitCode=2;
}
main().catch(error=>{
 const code=/^[A-Z][A-Z0-9_]{2,100}$/.test(error?.message??'')?error.message:'MACRO_PREFLIGHT_ERROR';
 console.error(JSON.stringify({ready:false,activationAuthorized:false,code}));
 process.exitCode=1;
});
