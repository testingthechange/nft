import {withMarketplaceDatabase} from './marketplacePersistence.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function stageExportRequest(b,run=withMarketplaceDatabase){
 if(!b||(b.record_id!==undefined&&(!Number.isSafeInteger(b.record_id)||b.record_id<1))||!uuid.test(b.request_id||'')||!uuid.test(b.agreement_id||'')||
 !/^[1-9][0-9]*$/.test(b.registration_id||'')||!/^COPY-BETA-[1-9][0-9]*$/.test(b.copy_number||'')||
 b.network!=='polygon-amoy'||!/^0x[0-9a-f]{40}$/i.test(b.contract_address||'')||
 !/^[1-9][0-9]*$/.test(b.token_id||'')||!['accept','withdraw','renew'].includes(b.action))throw Error('INVALID_EXPORT_REQUEST');
 const contract=b.contract_address.toLowerCase();
 const asset=[b.network,contract,b.token_id];
 const matches=r=>(!r.ownership_record_id||!b.record_id||r.ownership_record_id===String(b.record_id))&&r.agreement_id===b.agreement_id.toLowerCase()&&r.registration_id===b.registration_id&&r.copy_number===b.copy_number&&r.network===b.network&&r.contract_address===contract&&r.token_id===b.token_id;
 return run(async db=>{
  await db.query('BEGIN');
  try{
   await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[asset.join(':')]);
   const existing=(await db.query('SELECT * FROM ajine_private.export_requests WHERE id=$1',[b.request_id])).rows[0];
   const pending=(await db.query("SELECT * FROM ajine_private.export_requests WHERE network=$1 AND contract_address=$2 AND token_id=$3 AND status='pending'",asset)).rows[0];
   let row;
   if(b.action==='withdraw'){
    if(!existing||!matches(existing))throw Error('EXPORT_REQUEST_MISMATCH');
    row=existing.status==='withdrawn'?existing:(await db.query("UPDATE ajine_private.export_requests SET status='withdrawn',withdrawn_at=now() WHERE id=$1 RETURNING *",[existing.id])).rows[0];
   }else if(existing){
    if(!matches(existing))throw Error('EXPORT_REQUEST_MISMATCH');
    row=existing;
   }else if(pending){
    if(!matches(pending))throw Error('EXPORT_PENDING_CONFLICT');
    row=pending;
   }else{
    const prior=(await db.query('SELECT * FROM ajine_private.export_requests WHERE agreement_id=$1 ORDER BY created_at DESC LIMIT 1',[b.agreement_id])).rows[0];
    if((b.action==='renew'&&!prior)||(prior&&(!matches(prior)||prior.status!=='withdrawn')))throw Error('EXPORT_LIFECYCLE_CONFLICT');
    row=(await db.query('INSERT INTO ajine_private.export_requests(id,agreement_id,registration_id,copy_number,network,contract_address,token_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[b.request_id,b.agreement_id,b.registration_id,b.copy_number,...asset])).rows[0];
   }
   if(b.record_id&&!row.ownership_record_id&&row.status==='pending'){
    row=(await db.query("UPDATE ajine_private.export_requests SET ownership_record_id=$2 WHERE id=$1 AND ownership_record_id IS NULL AND status='pending' RETURNING *",[row.id,String(b.record_id)])).rows[0];
    if(!row)throw Error('EXPORT_RECORD_CONFLICT');
   }
   await db.query('COMMIT');
   return {packageStatus:row.package_status,requestId:row.id,agreementId:row.agreement_id,status:row.status,stored:true,execution_enabled:false};
  }catch(e){await db.query('ROLLBACK');throw e;}
 });
}
