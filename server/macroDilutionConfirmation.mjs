import {createHash} from 'node:crypto';
// Trusted server-only adapter. db must be a separate committed-state reader.
export async function confirmMacroDilution({requestId,db,token=process.env.AJINE_DIRECTUS_TOKEN,apply=false}){
 if(!/^[1-9][0-9]*$/.test(String(requestId))||!token)throw Error('REQUEST_ID_AND_TOKEN_REQUIRED');
 const url='https://directus-on-nft.onrender.com/items/AJINE_Macro_Allocation_Requests/'+requestId;
 async function api(method='GET',body){
  const res=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(!res.ok)throw Error('DIRECTUS_CONFIRMATION_HTTP_'+res.status);
  return (await res.json()).data;
 }
 const request=await api();
 if(!request||request.edition_code!=='GLOBAL-MACRO-I'||typeof request.request_code!=='string'||!request.request_code.trim())throw Error('INVALID_REQUEST');
 const hex=createHash('sha256').update(JSON.stringify([request.edition_code,request.request_code])).digest('hex').slice(0,32);
 const eventId=hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
 const {rows}=await db.query(`SELECT b.collection_code,b.quantity,s.edition_code,s.rarity_tier,e.collection_code AS source_collection_code,
 (SELECT coalesce(sum(r.quantity),0) FROM ajine_private.macro_dilution_batch_releases r WHERE r.event_id=b.event_id) AS release_total
 FROM ajine_private.macro_dilution_batches b JOIN ajine_private.mystery_release_supply s ON s.release_id=b.source_release JOIN ajine_private.macro_root_release_identity i ON i.release_id=s.release_id AND i.edition_code=s.edition_code JOIN ajine_private.macro_edition_roots e ON e.edition_code=i.edition_code AND e.collection_id=i.collection_id WHERE b.event_id=$1`,[eventId]);
 const e=rows[0];
 if(rows.length!==1||e.collection_code!==request.collection_code||e.source_collection_code!==request.source_collection_code||e.edition_code!==request.edition_code||e.rarity_tier!==request.rarity_tier||String(e.quantity)!==String(request.requested_inventory_qty)||String(e.release_total)!==String(e.quantity))throw Error('COMMITTED_EVENT_MISMATCH');
 const patch={confirmed_inventory_qty:Number(e.quantity),macro_transfer_ref:eventId,allocation_status:'confirmed'};
 if(!Number.isSafeInteger(patch.confirmed_inventory_qty)||patch.confirmed_inventory_qty<=0)throw Error('INVALID_CONFIRMED_QUANTITY');
 const matches=r=>Object.entries(patch).every(([k,v])=>String(r?.[k])===String(v));
 if(matches(request))return {...patch,alreadyConfirmed:true,writeback:true,inventoryChanged:false};
 if(request.allocation_status!=='draft'||String(request.confirmed_inventory_qty)!=='0'||request.macro_transfer_ref!=null)throw Error('REQUEST_STATE_CONFLICT');
 if(!apply)return {...patch,writeback:false,inventoryChanged:false};
 // Requires exclusive trusted writer and immutable approved request fields before live use.
 await api('PATCH',patch);
 if(!matches(await api()))throw Error('CONFIRMATION_READBACK_FAILED');
 return {...patch,writeback:true,inventoryChanged:false};
}
