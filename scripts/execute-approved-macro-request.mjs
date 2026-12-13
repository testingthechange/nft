import {readApprovalInputs} from '../server/macroApprovalBridge.mjs';
import {executeMacroBlueprint} from '../server/macroBlueprintDiluter.mjs';
import {connectMacroExecutor} from '../server/macroExecutorConnection.mjs';
const [requestId,rootReleaseId,...flags]=process.argv.slice(2);
if(!/^[1-9][0-9]*$/.test(requestId||'')||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rootReleaseId||'')||flags.some(f=>f!=='--apply')||flags.length>1)throw Error('INVALID_ARGUMENTS');
const apply=flags.includes('--apply');
const approvedDigest=process.env.AJINE_APPROVED_BLUEPRINT_DIGEST;
if(apply&&(process.env.AJINE_CONFIRM_MACRO_EXECUTION!=='YES'||!/^[0-9a-f]{64}$/.test(approvedDigest||'')))throw Error('EXPLICIT_APPROVAL_REQUIRED');
const inputs=await readApprovalInputs(requestId,rootReleaseId);
const preview=await executeMacroBlueprint(inputs);
const client=await connectMacroExecutor();
try{
 const args=[preview.eventId,preview.rootReleaseId,preview.collectionCode,preview.quantity,JSON.stringify(preview.releases),preview.digest];
 const approval=await client.query('SELECT event_id FROM ajine_private.macro_allocation_approvals WHERE event_id=$1 AND source_release=$2 AND collection_code=$3 AND quantity=$4 AND releases=$5::jsonb AND blueprint_digest=$6',args);
 if(approval.rowCount!==1)throw Error('TRUSTED_APPROVAL_MISMATCH');
 if(!apply){console.log(JSON.stringify({...preview,approvalVerified:true,executorVerified:true,inventoryChanged:false}));}
 else{const result=await executeMacroBlueprint({...inputs,approvedDigest,client,apply:true});console.log(JSON.stringify({...result,approvalVerified:true,executorVerified:true}));}
}finally{await client.end();}
