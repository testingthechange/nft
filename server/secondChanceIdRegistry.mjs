import {generateSecondChanceIds} from './secondChanceIdGenerator.mjs';
// Explicit caller only; no scheduler or Macro activation.
export async function registerSecondChanceIds(request,{secret,token=process.env.AJINE_DIRECTUS_TOKEN,fetchImpl=fetch}={}){
 const generated=generateSecondChanceIds(request,{secret});
 if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
 const base='https://directus-on-nft.onrender.com/items/AJINE_Second_Chance_Registry';
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 async function read(){
  const rows=[];
  for(let offset=0;;offset+=100){
   const url=new URL(base);
   url.searchParams.set('filter[macro_request_id][_eq]',generated.requestId);
   url.searchParams.set('fields','id,second_chance_id,macro_request_id,generated_at,status');
   url.searchParams.set('sort','id');
   url.searchParams.set('limit','100');
   url.searchParams.set('offset',String(offset));
   const r=await fetchImpl(url.toString(),{headers,redirect:'error',signal:AbortSignal.timeout(20000)});
   if(!r.ok)throw Error('SECOND_CHANCE_REGISTRY_READ_FAILED');
   const page=(await r.json()).data;
   if(!Array.isArray(page)||page.length>100)throw Error('SECOND_CHANCE_REGISTRY_INVALID');
   rows.push(...page);
   if(rows.length>generated.count)throw Error('SECOND_CHANCE_REQUEST_CONFLICT');
   if(page.length===0)break;
  }
  return rows;
 }
 function verify(rows){
  const expected=new Set(generated.ids);
  const actual=new Set(rows.map(r=>r.second_chance_id));
  if(actual.size!==rows.length||rows.some(r=>r.macro_request_id!==generated.requestId||!expected.has(r.second_chance_id)||!r.generated_at||r.status!=='generated')||rows.length!==generated.count)throw Error('SECOND_CHANCE_REQUEST_CONFLICT');
 }
 let rows=await read();
 if(rows.length===0&&generated.count>0){
  const generated_at=new Date().toISOString();
  const body=generated.ids.map(second_chance_id=>({second_chance_id,macro_request_id:generated.requestId,generated_at,status:'generated'}));
  const r=await fetchImpl(base,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('SECOND_CHANCE_REGISTRY_WRITE_FAILED');
  rows=await read();
 }
 verify(rows);
 return Object.freeze({...generated,registered:true,issued:true});
}
