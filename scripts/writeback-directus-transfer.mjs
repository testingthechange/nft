// Operator-only writeback. Polygon confirmation and Directus seller ownership MUST be checked first.
// No public route, no wallet signing, no new paid service.
// A failed/ambiguous PATCH requires read-only inspection before any further attempt.
import {preflightDirectusOwnership} from './preflight-directus-transfer.mjs';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const base='https://directus-on-nft.onrender.com';

export async function writebackDirectusOwner(bidId,{
 env=process.env,request=fetch,preflight=preflightDirectusOwnership
}={}){
 if(!uuid.test(bidId||''))throw Error('INVALID_BID_ID');
 // Force dry-run by default. Prevent accidental production/background execution.
 if(env.AJINE_DIRECTUS_OWNER_WRITE_CONFIRM!=='TRANSFER_CONFIRMED_COPY')throw Error('DIRECTUS_OWNER_WRITE_DISABLED');
 if(env.AJINE_DIRECTUS_OWNER_WRITE_BID!==bidId)throw Error('TRANSFER_BID_CONFIRMATION_REQUIRED');
 if(!env.AJINE_DIRECTUS_TOKEN)throw Error('DIRECTUS_TOKEN_MISSING');
 const check=await preflight(bidId,{env,request,includePrivateOwners:true});
 if(!check.ok||check.readOnly!==true||check.polygonVerified!==true||
   !/^user_[A-Za-z0-9]+$/.test(check.sellerOwner||'')||
   !/^user_[A-Za-z0-9]+$/.test(check.buyerOwner||'')||
   check.sellerOwner===check.buyerOwner)throw Error('DIRECTUS_PREFLIGHT_INVALID');
 if(check.directusOwnerState==='already_updated')return {ok:true,alreadyUpdated:true,bidId,registrationId:check.registrationId};
 if(check.directusOwnerState!=='ready')throw Error('DIRECTUS_OWNER_NOT_READY');
 const headers={Authorization:'Bearer '+env.AJINE_DIRECTUS_TOKEN,'Content-Type':'application/json'};
 // Read schema to discover the true Directus primary key. Never assume registration_id is PK.
 const schemaResponse=await request(base+'/fields/Abum_Registration',{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!schemaResponse.ok)throw Error('DIRECTUS_SCHEMA_UNAVAILABLE');
 const fields=(await schemaResponse.json()).data;
 if(!Array.isArray(fields))throw Error('DIRECTUS_SCHEMA_INVALID');
 const primary=fields.filter(f=>f?.schema?.is_primary_key===true);
 if(primary.length!==1||typeof primary[0].field!=='string'||!/^[A-Za-z][A-Za-z0-9_]*$/.test(primary[0].field))throw Error('DIRECTUS_PRIMARY_KEY_AMBIGUOUS');
 const pk=primary[0].field;
 const params=new URLSearchParams({'filter[registration_id][_eq]':String(check.registrationId),fields:[pk,'registration_id','album_id','album_copy_number','registered_owner_id'].join(','),limit:'2'});
 const source=await request(base+'/items/Abum_Registration?'+params,{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!source.ok)throw Error('DIRECTUS_COPY_READ_FAILED');
 const rows=(await source.json()).data;
 if(!Array.isArray(rows)||rows.length!==1)throw Error('DIRECTUS_COPY_AMBIGUOUS');
 const row=rows[0];
 if(typeof row[pk]!=='string'&&typeof row[pk]!=='number')throw Error('DIRECTUS_PRIMARY_KEY_INVALID');
 if(String(row.registration_id)!==String(check.registrationId)||row.album_copy_number!==check.copyNumber||
    row.registered_owner_id!==check.sellerOwner)throw Error('DIRECTUS_OWNER_CHANGED_STOP');
 // Re-run the whole blockchain+registry preflight immediately before write.
 const again=await preflight(bidId,{env,request,includePrivateOwners:true});
 if(again.directusOwnerState!=='ready'||again.buyerOwner!==check.buyerOwner||again.sellerOwner!==check.sellerOwner||
    String(again.registrationId)!==String(check.registrationId))throw Error('DIRECTUS_PREFLIGHT_CHANGED');
 // Explicitly guarded single-copy PATCH. This is the only write in this script.
 const target=base+'/items/Abum_Registration/'+encodeURIComponent(String(row[pk]));
 let patchStatus='unknown';
 try {
  const res=await request(target,{method:'PATCH',headers,body:JSON.stringify({registered_owner_id:check.buyerOwner}),
    redirect:'error',signal:AbortSignal.timeout(10000)});
  patchStatus=res.ok?'accepted':'rejected';
 } catch {patchStatus='unknown';}
 // Always read authoritative owner after any PATCH outcome; never blind-retry.
 const verifyParams=new URLSearchParams({'filter[registration_id][_eq]':String(check.registrationId),fields:'registration_id,album_copy_number,registered_owner_id',limit:'2'});
 const verify=await request(base+'/items/Abum_Registration?'+verifyParams,{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!verify.ok)throw Error('DIRECTUS_WRITE_RECONCILIATION_REQUIRED');
 const observed=(await verify.json()).data;
 if(!Array.isArray(observed)||observed.length!==1||String(observed[0].registration_id)!==String(check.registrationId)||
    observed[0].album_copy_number!==check.copyNumber)throw Error('DIRECTUS_WRITE_RECONCILIATION_REQUIRED');
 if(observed[0].registered_owner_id!==check.buyerOwner)throw Error('DIRECTUS_WRITE_NOT_CONFIRMED_'+patchStatus.toUpperCase());
 return {ok:true,updated:true,bidId,registrationId:check.registrationId,copyNumber:check.copyNumber,
   directusVerified:true,polygonVerified:true};
}
if(process.argv[1]?.endsWith('/writeback-directus-transfer.mjs')){
 writebackDirectusOwner(process.argv[2]).then(r=>console.log(JSON.stringify(r)))
  .catch(e=>{console.error('DIRECTUS_OWNER_WRITE_HELD',String(e.message||'UNKNOWN').slice(0,160));process.exitCode=1;});
}
