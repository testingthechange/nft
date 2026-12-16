import pg from 'pg';
import {dilutionManualControl as target,planDilutionManualControlRetirement} from '../server/dilutionManualControlRetirement.mjs';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(a=>a!=='--apply')||(apply&&process.env.AJINE_CONFIRM_REMOVE_DILUTION_MANUAL_CONTROLS!=='YES'))throw Error('REMOVE_DILUTION_MANUAL_CONTROL_CONFIRMATION_REQUIRED');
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
 const before=planDilutionManualControlRetirement(await read(apply));
 if(apply){
  if(before.active){
   const changed=await db.query("UPDATE public.directus_flows SET status='inactive' WHERE id=$1 AND status='active' RETURNING id",[before.ids[0]]);
   if(changed.rowCount!==1)throw Error('DILUTION_MANUAL_CONTROL_RETIREMENT_FAILED');
  }
  // Do not rewrite the request or its accounting; remove only the obsolete UI instruction.
  await db.query(`UPDATE public.directus_fields
   SET note='Macro-controlled: draft, serial_submitted (queued only), confirmed (historical or completed). Manual submission control retired; automatic submission remains gated.'
   WHERE collection=$1 AND field='allocation_status' AND readonly=true
   AND note='Macro-controlled: draft, serial_submitted (queued only), confirmed (historical or completed). Submit saved drafts via the manual flow.'`,[target.collection]);
 }
 const after=planDilutionManualControlRetirement(await read());
 if(apply&&after.active!==0)throw Error('DILUTION_MANUAL_CONTROL_READBACK_FAILED');
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,manualControlsFound:before.found,controlsDeactivated:apply?before.active:0,activeManualControls:after.active,flowRecordsPreserved:true,inventoryChanged:false,requestChanged:false,automaticSubmissionEnabled:false}));
}catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}finally{await db.end().catch(()=>{});}
