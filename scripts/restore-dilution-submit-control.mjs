import pg from 'pg';
import {dilutionManualControl as target,planIndependentDilutionControlRestore} from '../server/dilutionManualControlRetirement.mjs';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(a=>a!=='--apply')||(apply&&process.env.AJINE_CONFIRM_RESTORE_DILUTION_SUBMIT_CONTROL!=='YES'))throw Error('RESTORE_DILUTION_SUBMIT_CONTROL_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const read=async(lock=false)=>(await db.query(`SELECT f.id::text AS id,f.name,f.status,f.trigger,f.options::jsonb AS options,
 o.id::text AS operation_id,o.type,o.options::jsonb AS operation_options
 FROM public.directus_flows f LEFT JOIN public.directus_operations o ON o.id=f.operation AND o.flow=f.id
 WHERE f.id=$1 OR f.name=$2 OR (f.trigger='manual' AND f.options::jsonb->'collections' ? $3)
 ORDER BY f.id${lock?' FOR UPDATE OF f':''}`,[target.id,target.name,target.collection])).rows;
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply)await db.query("SELECT pg_advisory_xact_lock(hashtext('ajine:serial-dilution-submit-control'))");
 const {rows:[guard]}=await db.query(`SELECT EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
 WHERE t.tgrelid='public."AJINE_Macro_Allocation_Requests"'::regclass AND t.tgname='macro_serial_dilution_submission_guard'
 AND t.tgenabled='O' AND p.prosrc LIKE '%SERIAL_DILUTION_DRAFT_NOT_ELIGIBLE%') AS submission_guard,
 (SELECT count(*)::int FROM public.directus_permissions WHERE collection IN ('*','AJINE_Macro_Allocation_Requests')) AS explicit_permissions`);
 if(!guard?.submission_guard||guard.explicit_permissions!==0)throw Error('DILUTION_SUBMIT_GUARD_OR_PERMISSION_REVIEW_REQUIRED');
 const before=planIndependentDilutionControlRestore(await read(apply));
 if(apply){
  if(before.reactivate.length){
   const changed=await db.query("UPDATE public.directus_flows SET status='active' WHERE id=$1 AND status='inactive' RETURNING id",[before.reactivate[0]]);
   if(changed.rowCount!==1)throw Error('DILUTION_SUBMIT_CONTROL_RESTORE_FAILED');
  }
  await db.query(`UPDATE public.directus_fields
   SET note='Macro-controlled: draft, serial_submitted (queued only), confirmed (historical or completed). Submit saved drafts through the independent Dilution flow, not an Arena drop.'
   WHERE collection=$1 AND field='allocation_status' AND readonly=true
   AND note IN ('Macro-controlled: draft, serial_submitted (queued only), confirmed (historical or completed). Manual submission control retired; automatic submission remains gated.',
                'Macro-controlled: draft, serial_submitted (queued only), confirmed (historical or completed). Submit saved drafts via the manual flow.')`,[target.collection]);
 }
 const after=planIndependentDilutionControlRestore(await read());
 if(apply&&after.active!==1)throw Error('DILUTION_SUBMIT_CONTROL_RESTORE_READBACK_FAILED');
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,controlsRestored:apply?before.reactivate.length:0,activeDilutionControls:after.active,submissionGuard:true,queuesOnly:true,independentOfArena:true,inventoryChanged:false,requestChanged:false,executionEnabled:false}));
}catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}finally{await db.end().catch(()=>{});}
