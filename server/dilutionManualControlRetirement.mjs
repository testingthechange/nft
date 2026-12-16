// Retire only the installed manual Directus submission control, not its guards,
// journal, serial exchange, or allocation-request data.
export const dilutionManualControl=Object.freeze({
 id:'fd9aa252-988d-4403-be18-45ecc3233fa7',
 name:'Submit Dilution Request',
 operation:'6b39c7d1-2e15-4d53-9d8d-43e8565ad186',
 collection:'AJINE_Macro_Allocation_Requests'
});
export const manualTriggerKeys=Object.freeze(['{{ $trigger.keys }}','{{ $trigger.body.keys }}']);
export function planDilutionManualControlRetirement(rows){
 const target=dilutionManualControl;
 if(!Array.isArray(rows)||rows.length>1)throw Error('DILUTION_MANUAL_CONTROL_REVIEW_REQUIRED');
 if(!rows.length)return {active:0,found:0,ids:[]};
 const r=rows[0],o=r.options,op=r.operation_options;
 if(r.id!==target.id||r.name!==target.name||r.trigger!=='manual'||!['active','inactive'].includes(r.status)||
 r.operation_id!==target.operation||r.type!=='item-update'||!Array.isArray(o?.collections)||
 o.collections.length!==1||o.collections[0]!==target.collection||o.location!=='item'||op?.collection!==target.collection||
 op.permissions!=='$trigger'||op.emitEvents!==false||!manualTriggerKeys.includes(op.key)||
 op.payload?.allocation_status!=='serial_submitted'||Object.keys(op.payload).length!==1)
 throw Error('DILUTION_MANUAL_CONTROL_REVIEW_REQUIRED');
 return {active:r.status==='active'?1:0,found:1,ids:r.status==='active'?[r.id]:[]};
}

// Restoration is independent of Arena and must use the exact saved control.
// If the record is missing or another flow conflicts, stop rather than creating
// a duplicate or activating a different operation.
export function planIndependentDilutionControlRestore(rows){
 const existing=planDilutionManualControlRetirement(rows);
 if(existing.found!==1)throw Error('DILUTION_SAVED_CONTROL_REQUIRED');
 return {found:1,active:existing.active,reactivate:existing.active===0?[dilutionManualControl.id]:[]};
}
