import {isDeepStrictEqual} from 'node:util';
import {dilutionManualControl as target,planIndependentDilutionControlRestore,manualTriggerKeys} from './dilutionManualControlRetirement.mjs';
const origin='https://directus-on-nft.onrender.com';
export function planDilutionButtonRuntimeRepair(flow,op){
 const check=planIndependentDilutionControlRestore([{id:flow?.id,name:flow?.name,status:flow?.status,trigger:flow?.trigger,options:flow?.options,
  operation_id:flow?.operation,type:op?.type,operation_options:op?.options}]);
 if(check.active!==1||op.id!==target.operation||op.flow!==target.id||op.resolve!==null||op.reject!==null||
  flow.options.requireSelection!==true||flow.options.requireConfirmation!==true||flow.options.async!==false||
  (op.options.query!=null&&!(typeof op.options.query==='object'&&Object.keys(op.options.query).length===0)))
  throw Error('DILUTION_BUTTON_RUNTIME_REVIEW_REQUIRED');
 return {...op.options,key:manualTriggerKeys[1]};
}
// The Directus operations API reloads the flow manager when an operation is
// updated. Direct SQL metadata updates do not. No request/flow trigger is called.
export async function repairDilutionButtonRuntime({token,fetcher=fetch,apply=false}={}){
 if(typeof token!=='string'||!token.trim())throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
 async function api(path,method='GET',body){
  const r=await fetcher(origin+path,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
   ...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('DIRECTUS_FLOW_API_'+r.status+'_'+method);
  const result=await r.json();
  if(!result?.data)throw Error('DIRECTUS_FLOW_RESPONSE_INVALID');
  return result.data;
 }
 const [flow,op]=await Promise.all([api('/flows/'+target.id),api('/operations/'+target.operation)]);
 const next=planDilutionButtonRuntimeRepair(flow,op);
 if(apply){
  // Even an already-correct key is saved through the API to reload the running handler.
  await api('/operations/'+target.operation,'PATCH',{options:next});
  const [afterFlow,afterOp]=await Promise.all([api('/flows/'+target.id),api('/operations/'+target.operation)]);
  const checked=planDilutionButtonRuntimeRepair(afterFlow,afterOp);
  if(!isDeepStrictEqual(afterOp.options,next)||!isDeepStrictEqual(checked,next))throw Error('DILUTION_BUTTON_RUNTIME_READBACK_FAILED');
 }
 return {apply,flowId:target.id,operationId:target.operation,selectedKeysPath:next.key,active:true,apiSavePerformed:apply,
  triggerAccountabilityPreserved:true,confirmationRequired:true,selectionRequired:true,queuesOnly:true,requestChanged:false,inventoryChanged:false,executionPerformed:false};
}
