import {approveMacroRequest} from '../server/macroApprovalBridge.mjs';
const [requestId,rootReleaseId]=process.argv.slice(2);
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_MACRO_APPROVAL!=='YES')throw Error('CONFIRMATION_REQUIRED');
console.log(JSON.stringify(await approveMacroRequest({requestId,rootReleaseId,apply,approvedDigest:process.env.AJINE_APPROVED_BLUEPRINT_DIGEST})));
