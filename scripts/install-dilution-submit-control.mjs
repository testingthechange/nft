import pg from 'pg';
import {readFile} from 'node:fs/promises';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(a=>a!=='--apply')||(apply&&process.env.AJINE_CONFIRM_DILUTION_SUBMIT_CONTROL!=='YES'))throw Error('DILUTION_SUBMIT_CONTROL_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const flow='fd9aa252-988d-4403-be18-45ecc3233fa7';
const op='6b39c7d1-2e15-4d53-9d8d-43e8565ad186';
const collection='AJINE_Macro_Allocation_Requests';
const name='Submit Dilution Request';
const options={collections:[collection],location:'item',requireSelection:true,requireConfirmation:true,confirmationDescription:'Submit this saved draft for future serial conversion. No cards will be allocated now.',async:false};
const operationOptions={collection,permissions:'$trigger',emitEvents:false,key:'{{ $trigger.keys }}',payload:{allocation_status:'serial_submitted'}};
try{
 await db.connect();await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const perms=(await db.query("SELECT count(*)::int AS n FROM public.directus_permissions WHERE collection IN ('*','AJINE_Macro_Allocation_Requests')")).rows[0].n;
 if(perms!==0)throw Error('DILUTION_SUBMIT_PERMISSIONS_REVIEW_REQUIRED');
 const before=(await db.query(`SELECT id,name,status,trigger,operation,options::jsonb=$3::jsonb AS matches FROM public.directus_flows WHERE id=$1 OR name=$2`,[flow,name,JSON.stringify(options)])).rows;
 if(before.length>1||before.some(r=>r.id!==flow||r.name!==name||r.trigger!=='manual'||r.operation!==op||r.matches!==true||r.status!=='active'))throw Error('DILUTION_SUBMIT_FLOW_CONFLICT');
 if(apply){
  await db.query("SELECT pg_advisory_xact_lock(hashtext('ajine:serial-dilution-submit-control'))");
  await db.query(await readFile(new URL('../server/migrations/dilution_submission_guard.sql',import.meta.url),'utf8'));
  if(!before.length){
   await db.query(`INSERT INTO public.directus_flows(id,name,icon,description,status,trigger,accountability,options)
    VALUES($1,$2,'send','Queue a validated serial Dilution draft. No inventory allocation.','active','manual','all',$3::json)`,[flow,name,JSON.stringify(options)]);
   await db.query(`INSERT INTO public.directus_operations(id,name,key,type,position_x,position_y,options,flow)
    VALUES($1,'Seal saved draft','submit_draft','item-update',25,5,$2::json,$3)`,[op,JSON.stringify(operationOptions),flow]);
   await db.query('UPDATE public.directus_flows SET operation=$2 WHERE id=$1',[flow,op]);
  }
  const verified=(await db.query(`SELECT count(*)::int AS n FROM public.directus_flows f JOIN public.directus_operations o ON o.id=f.operation AND o.flow=f.id
   WHERE f.id=$1 AND f.status='active' AND f.trigger='manual' AND f.options::jsonb=$2::jsonb AND o.id=$3 AND o.type='item-update' AND o.options::jsonb=$4::jsonb`,[flow,JSON.stringify(options),op,JSON.stringify(operationOptions)])).rows[0].n;
  if(verified!==1)throw Error('SUBMIT_CONTROL_READBACK_FAILED');
  await db.query(`UPDATE public.directus_fields SET note='Macro-controlled: draft, serial_submitted (queued only), confirmed (historical or completed). Submit saved drafts via the manual flow.'
   WHERE collection=$1 AND field='allocation_status' AND readonly=true`,[collection]);
  // Prove the existing confirmed historical record cannot be submitted, without changing it.
  const past=(await db.query(`SELECT id FROM public."AJINE_Macro_Allocation_Requests" WHERE allocation_status='confirmed' LIMIT 1`)).rows[0];
  if(past){
   await db.query('SAVEPOINT historical_guard');
   let blocked=false;
   try{await db.query(`UPDATE public."AJINE_Macro_Allocation_Requests" SET allocation_status='serial_submitted' WHERE id=$1`,[past.id]);}
   catch(e){blocked=String(e.message).includes('SERIAL_DILUTION_DRAFT_NOT_ELIGIBLE');}
   await db.query('ROLLBACK TO SAVEPOINT historical_guard');
   await db.query('RELEASE SAVEPOINT historical_guard');
   if(!blocked)throw Error('HISTORICAL_REQUEST_GUARD_FAILED');
  }
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,verified:true,flow:name,location:'allocation request item',submissionStatus:'serial_submitted',executionEnabled:false,inventoryChanged:false,legacySchedulerChanged:false,historyChanged:false,visualVerificationPending:true}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
