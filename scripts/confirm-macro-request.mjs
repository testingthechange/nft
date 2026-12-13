import pg from 'pg';
import {readApprovalInputs} from '../server/macroApprovalBridge.mjs';
import {executeMacroBlueprint} from '../server/macroBlueprintDiluter.mjs';
const [id,root,...flags]=process.argv.slice(2);
const apply=flags.includes('--apply');
if(!/^[1-9][0-9]*$/.test(id||'')||!/^[0-9a-f-]{36}$/i.test(root||'')||flags.length>1||flags.some(f=>f!=='--apply'))throw Error('INVALID_ARGUMENTS');
const digest=process.env.AJINE_APPROVED_BLUEPRINT_DIGEST;
if(!/^[0-9a-f]{64}$/.test(digest||'')||(apply&&process.env.AJINE_CONFIRM_MACRO_WRITEBACK!=='YES'))throw Error('EXPLICIT_APPROVAL_REQUIRED');
const inputs=await readApprovalInputs(id,root);
const request=inputs.request;
const confirmed=request.allocation_status==='confirmed';
if(confirmed)inputs.request={...request,allocation_status:'draft',confirmed_inventory_qty:0,macro_transfer_ref:null};
const p=await executeMacroBlueprint(inputs);
if(p.digest!==digest)throw Error('DIGEST_MISMATCH');
const patch={allocation_status:'confirmed',confirmed_inventory_qty:p.quantity,macro_transfer_ref:p.eventId};
const matches=r=>r.allocation_status===patch.allocation_status&&String(r.confirmed_inventory_qty)===String(p.quantity)&&r.macro_transfer_ref===p.eventId;
if(confirmed&&!matches(request))throw Error('CONFIRMATION_CONFLICT');
const client=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL});
if(!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('DATABASE_URL_REQUIRED');
await client.connect();
try{
 await client.query('BEGIN READ ONLY');
 const {rows}=await client.query(`SELECT b.event_id FROM ajine_private.macro_dilution_batches b JOIN ajine_private.macro_allocation_approvals a USING(event_id)
 WHERE b.event_id=$1 AND b.source_release=$2 AND b.collection_code=$3 AND b.quantity=$4 AND b.releases=$5::jsonb
 AND a.source_release=b.source_release AND a.collection_code=b.collection_code AND a.quantity=b.quantity AND a.releases=b.releases AND a.blueprint_digest=$6
 AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(b.releases) AS r(release_id uuid,quantity bigint)
 WHERE NOT EXISTS (SELECT 1 FROM ajine_private.macro_dilution_transfers t WHERE t.request_id=b.event_id::text||':'||r.release_id::text AND t.source_release=b.source_release AND t.target_release=r.release_id AND t.quantity=r.quantity))
 AND (SELECT count(*) FROM ajine_private.macro_dilution_transfers t WHERE t.request_id LIKE b.event_id::text||':%')=jsonb_array_length(b.releases)`,[p.eventId,root,p.collectionCode,p.quantity,JSON.stringify(p.releases),digest]);
 if(rows.length!==1)throw Error('COMMITTED_TRANSFER_NOT_VERIFIED');
}finally{await client.query('ROLLBACK');await client.end();}
if(apply&&!confirmed){
 const latest=await readApprovalInputs(id,root);
 if(JSON.stringify(latest.request)!==JSON.stringify(request))throw Error('REQUEST_CHANGED');
 const url='https://directus-on-nft.onrender.com/items/AJINE_Macro_Allocation_Requests/'+id;
 const res=await fetch(url,{method:'PATCH',headers:{Authorization:'Bearer '+process.env.AJINE_DIRECTUS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(patch),redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error('WRITEBACK_FAILED');
}
if(apply||confirmed){const latest=await readApprovalInputs(id,root);if(!matches(latest.request))throw Error('CONFIRMATION_READBACK_FAILED');}
console.log(JSON.stringify({eventId:p.eventId,quantity:p.quantity,ledgerVerified:true,confirmationWriteback:apply||confirmed,alreadyConfirmed:confirmed,inventoryChanged:false,patch}));
