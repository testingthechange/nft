import {recoverJingleIntake} from './pipeline2JingleIntake.mjs';
const base='https://directus-on-nft.onrender.com/items/Jingle_Registry';
export async function registerProcessedJingles({reservationId,env=process.env,fetchImpl=fetch}={}){
 const output=await recoverJingleIntake({reservationId,env,fetchImpl});
 const headers={Authorization:'Bearer '+env.AJINE_DIRECTUS_TOKEN,'Content-Type':'application/json'};
 async function read(id){
  const url=new URL(base);
  url.searchParams.set('filter[jingle_id][_eq]',id);
  url.searchParams.set('limit','2');
  url.searchParams.set('fields','jingle_id,current_owner_reference,registration_status');
  const r=await fetchImpl(url,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('JINGLE_REGISTRATION_READ_FAILED');
  const rows=(await r.json()).data;
  if(!Array.isArray(rows)||rows.length>1)throw Error('JINGLE_REGISTRATION_CONFLICT');
  return rows[0]??null;
 }
 function verify(row,id){
  if(!row||row.jingle_id!==id||row.current_owner_reference!==output.directus.recipientId||row.registration_status!=='available')throw Error('JINGLE_REGISTRATION_MISMATCH');
 }
 for(const {jingleId} of output.directus.jingles){
  const existing=await read(jingleId);
  if(existing){verify(existing,jingleId);continue;}
  const response=await fetchImpl(base,{method:'POST',headers,body:JSON.stringify({jingle_id:jingleId,current_owner_reference:output.directus.recipientId,registration_status:'available'}),redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok){const reconciled=await read(jingleId);verify(reconciled,jingleId);continue;}
  verify(await read(jingleId),jingleId);
 }
 for(const {jingleId} of output.directus.jingles)verify(await read(jingleId),jingleId);
 return Object.freeze({...output.pipeline2,registryConfirmed:true});
}
