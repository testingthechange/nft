import {prepareSecondChanceMacroAssignment} from './secondChanceMacroAssignmentFrame.mjs';
// Explicit server adapter. A trusted Macro ledger verifier must be supplied.
// Never allocates inventory. No scheduler or public route calls this adapter.
export async function writeSecondChanceAssignments(input,{verifyAllocation,token=process.env.AJINE_DIRECTUS_TOKEN,fetchImpl=fetch}={}){
 const frame=prepareSecondChanceMacroAssignment(input);
 if(typeof verifyAllocation!=='function'||!token)throw Error('MACRO_VERIFIER_AND_TOKEN_REQUIRED');
 const base='https://directus-on-nft.onrender.com/items/AJINE_Second_Chance_Registry';
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const fields=['second_chance_id','macro_request_id','original_mystery_card_id','reward_mystery_card_id','reward_rarity','macro_allocation_ref','status'];
 async function call(url,method='GET',body){
  const r=await fetchImpl(url,{method,headers,redirect:'error',signal:AbortSignal.timeout(20000),...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok)throw Error('SECOND_CHANCE_WRITEBACK_'+r.status);
  return (await r.json()).data;
 }
 const matches=(row,record)=>fields.every(k=>row[k]===record[k])&&!!row.assigned_at;
 async function read(record){
  const url=new URL(base);url.searchParams.set('filter[second_chance_id][_eq]',record.second_chance_id);url.searchParams.set('limit','2');
  const rows=await call(url.toString());
  if(!Array.isArray(rows)||rows.length!==1||rows[0].macro_request_id!==record.macro_request_id||!Number.isSafeInteger(rows[0].id)||rows[0].id<1)throw Error('REGISTRY_ID_MISMATCH');
  return rows[0];
 }
 const pending=[];
 for(const record of frame.records){
  if(await verifyAllocation(record)!==true)throw Error('MACRO_ALLOCATION_NOT_VERIFIED');
  const row=await read(record);
  if(matches(row,record))continue;
  if(row.status!=='generated'||['original_mystery_card_id','reward_mystery_card_id','reward_rarity','macro_allocation_ref','assigned_at'].some(k=>row[k]!=null))throw Error('REGISTRY_ASSIGNMENT_CONFLICT');
  pending.push({row,record});
 }
 // Bulk update existing primary keys only. Production requires serialized trusted caller.
 if(pending.length){
  const assigned_at=new Date().toISOString();
  await call(base,'PATCH',pending.map(({row,record})=>({id:row.id,original_mystery_card_id:record.original_mystery_card_id,reward_mystery_card_id:record.reward_mystery_card_id,reward_rarity:record.reward_rarity,macro_allocation_ref:record.macro_allocation_ref,status:'assigned',assigned_at})));
 }
 for(const record of frame.records)if(!matches(await read(record),record))throw Error('REGISTRY_ASSIGNMENT_READBACK_FAILED');
 return {assigned:frame.records.length,registryWritten:true,inventoryChanged:false};
}
