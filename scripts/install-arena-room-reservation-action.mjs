import {pathToFileURL} from 'node:url';
export const flowId='c9c32e92-e4ac-47d4-b3cf-e2f8363f7e3b';
const checkId='a1dd2ac4-8b78-4e19-8778-2c4d73e28e70',requestId='9e9c44de-d78e-4bdf-826d-d8875ab8ab87',denyId='e3283904-9acf-4b9e-810c-0ee28cdf0c40';
export const apiUrl='https://ajine-nft-api.onrender.com/api/admin/arena-room-reservation';
export const flow={id:flowId,name:'Reserve Inventory',icon:'inventory_2',description:'Reserve the saved Micro and Macro offer quantities. Does not open the room.',trigger:'manual',accountability:'activity',options:{collections:['Arena_Rooms'],location:'item',requireSelection:true,requireConfirmation:true,confirmationDescription:'Reserve inventory for this saved room? This locks the exact products and posts both journals. Entry remains closed. Refresh the room to see the reservation status.',async:false,error_on_reject:true}};
export const operations=[
 {id:requestId,name:'Queue saved room',key:'reserve_inventory',type:'request',position_x:40,position_y:2,flow:flowId,resolve:null,reject:null,options:{method:'POST',url:apiUrl,headers:[{header:'Authorization',value:'Bearer {{ $env.AJINE_ARENA_ROOM_RESERVATION_TOKEN }}'},{header:'Content-Type',value:'application/json'}],body:{collection:'Arena_Rooms',keys:'{{ $trigger.body.keys }}'}}},
 {id:denyId,name:'Deny other users',key:'admin_required',type:'throw-error',position_x:40,position_y:22,flow:flowId,resolve:null,reject:null,options:{code:'ARENA_ADMIN_REQUIRED',status:'403',message:'Administrator access is required.'}},
 {id:checkId,name:'Administrator only',key:'check_admin',type:'condition',position_x:20,position_y:2,flow:flowId,resolve:requestId,reject:denyId,options:{filter:{$accountability:{admin:{_eq:true}}}}}
];
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const eq=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const matches=(actual,desired)=>Object.entries(desired).every(([k,v])=>eq(actual?.[k],v));
export async function installArenaRoomReservationAction(api,{apply=false,probe=async()=>false}={}){
 const fields=await api('/fields/Arena_Rooms');
 if(!['reservation_request','reserved_pairs','reservation_summary','offer_quantity'].every(k=>fields.some(f=>f.field===k)))throw Error('ARENA_RESERVATION_SCHEMA_REQUIRED');
 const readFlow=async()=> (await api('/flows?filter[id][_eq]='+flowId+'&limit=2'))[0];
 let old=await readFlow();
 if(old&&(!matches(old,flow)||!['inactive','active'].includes(old.status)||![null,checkId].includes(old.operation)))throw Error('ARENA_RESERVATION_FLOW_CONFLICT');
 const readOps=async()=>await api('/operations?filter[flow][_eq]='+flowId+'&limit=-1');
 const checkOps=rows=>{
  if(rows.some(o=>!operations.some(w=>w.id===o.id&&matches(o,w))))throw Error('ARENA_RESERVATION_OPERATION_CONFLICT');
 };
 let existing=old?await readOps():[];checkOps(existing);
 if(old?.status==='active'&&(existing.length!==operations.length||old.operation!==checkId))throw Error('ARENA_RESERVATION_ACTIVE_FLOW_INCOMPLETE');
 if(!apply)return {apply:false,flowInstalled:old?.status==='active',missingOperations:operations.length-existing.length,inventoryChanged:false,roomOpened:false};
 if(!await probe())throw Error('ARENA_RESERVATION_API_NOT_READY');
 if(!old){await api('/flows','POST',{...flow,status:'inactive',operation:null});old=await readFlow();}
 for(const op of operations)if(!existing.some(o=>o.id===op.id))await api('/operations','POST',op);
 existing=await readOps();checkOps(existing);
 if(existing.length!==operations.length)throw Error('ARENA_RESERVATION_OPERATION_READBACK_FAILED');
 if(old.status!=='active')await api('/flows/'+flowId,'PATCH',{operation:checkId,status:'active'});
 const saved=await readFlow();
 if(!saved||!matches(saved,flow)||saved.status!=='active'||saved.operation!==checkId)throw Error('ARENA_RESERVATION_FLOW_READBACK_FAILED');
 return {apply:true,flowInstalled:true,flowId,inventoryChanged:false,roomOpened:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const apply=process.argv.includes('--apply');
 if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_ARENA_ROOM_RESERVATION!=='YES'))throw Error('ARENA_RESERVATION_ACTION_CONFIRMATION_REQUIRED');
 const token=process.env.AJINE_DIRECTUS_TOKEN;if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
 const api=async(path,method='GET',data)=>{
  const res=await fetch('https://directus-on-nft.onrender.com'+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});
  if(!res.ok)throw Error(method+' '+path+' HTTP '+res.status);
  return res.status===204?null:(await res.json()).data;
 };
 const probe=async()=>{
  const secret=process.env.AJINE_ARENA_ROOM_RESERVATION_TOKEN;
  if(!secret||secret.length<32)throw Error('AJINE_ARENA_ROOM_RESERVATION_TOKEN_REQUIRED');
  const response=await fetch(apiUrl,{headers:{Authorization:'Bearer '+secret},redirect:'error',signal:AbortSignal.timeout(15000)});
  return response.ok&&(await response.json()).ready===true;
 };
 console.log(JSON.stringify(await installArenaRoomReservationAction(api,{apply,probe})));
}
