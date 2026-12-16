import {randomUUID} from 'node:crypto';
import {planSubmittedSerialDilutionInTransaction} from './readSubmittedSerialDilutionPlan.mjs';

// Explicit isolated transaction. No live commit path; the database also rejects a commit.
export async function executeSerialDilutionRollback(db,{requestId,random}={}){
 if(!Number.isSafeInteger(requestId)||requestId<1)throw Error('INVALID_SERIAL_DILUTION_REQUEST_ID');
 await db.query('BEGIN');
 try{
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  const {rows:[request]}=await db.query('SELECT id,allocation_status,requested_inventory_qty,confirmed_inventory_qty,macro_transfer_ref FROM public."AJINE_Macro_Allocation_Requests" WHERE id=$1 FOR UPDATE',[requestId]);
  if(!request||request.allocation_status!=='serial_submitted'||Number(request.confirmed_inventory_qty)!==0||request.macro_transfer_ref!==null)throw Error('SERIAL_DILUTION_NEW_SUBMISSION_REQUIRED');
  const stock=async()=>Number((await db.query("SELECT coalesce(sum(net_units),0)::bigint AS n FROM ajine_private.macro_official_ledger WHERE accounting_scope='collection1_serial_inventory' AND account_code='INVENTORY_ASSET'")).rows[0].n);
  const before=await stock();
  const plan=await planSubmittedSerialDilutionInTransaction(db,{requestId,random});
  const event=randomUUID();
  await db.query("SELECT set_config('ajine.serial_dilution_rollback','yes',true)");
  // One bulk insert, not two independently mutable pools.
  const rows=plan.pairs.map(p=>({source_release:p.sourceReleaseCode,source_character:p.sourceCharacterCode,source_serial:p.sourceSerial,destination_release:p.destinationReleaseCode,destination_character:p.destinationCharacterCode,destination_serial:p.destinationSerial,destination_rarity:p.destinationRarity}));
  await db.query(`INSERT INTO public."Dilution_Serial_Log"(request_id,transaction_ref,source_collection,source_release,source_character,source_serial,source_rarity,destination_collection,destination_release,destination_character,destination_serial,destination_rarity,macro_intake_rarity)
   SELECT $1::integer,$2::uuid,'STREET-PHARAOHS',j.source_release,j.source_character,j.source_serial,'Common',$3::text,j.destination_release,j.destination_character,j.destination_serial,j.destination_rarity,'Common'
   FROM jsonb_to_recordset($4::jsonb) j(source_release text,source_character text,source_serial text,destination_release text,destination_character text,destination_serial text,destination_rarity text)`,[requestId,event,plan.collectionCode,JSON.stringify(rows)]);
  const a=(await db.query(`SELECT count(*)::int AS lines,sum(debit_units)::int AS debits,sum(credit_units)::int AS credits,
   (sum(debit_units) FILTER(WHERE collection_code=$2))::int AS returned,
   (sum(credit_units) FILTER(WHERE collection_code='STREET-PHARAOHS'))::int AS supplied
   FROM ajine_private.macro_official_journal WHERE transaction_id=$1 AND event_type='DILUTION_SERIAL_CONVERSION'`,[event,plan.collectionCode])).rows[0];
  const after=await stock();
  if(a.lines!==plan.quantity*2||a.debits!==plan.quantity||a.credits!==plan.quantity||a.returned!==plan.quantity||a.supplied!==plan.quantity||before!==after)throw Error('SERIAL_DILUTION_ACCOUNTING_MISMATCH');
  const r=await db.query(`UPDATE public."AJINE_Macro_Allocation_Requests" SET allocation_status='confirmed',confirmed_inventory_qty=$2,macro_transfer_ref=$3,executed_at=now()
   WHERE id=$1 AND allocation_status='serial_submitted' RETURNING allocation_status`,[requestId,plan.quantity,event]);
  if(r.rowCount!==1||r.rows[0].allocation_status!=='confirmed')throw Error('SERIAL_DILUTION_CONFIRMATION_FAILED');
  // Force the deferred guard inside a savepoint to prove that a commit cannot succeed.
  await db.query('SAVEPOINT commit_guard');
  let protectedCommit=false;
  try{await db.query('SET CONSTRAINTS ALL IMMEDIATE');}
  catch(e){protectedCommit=String(e.message).includes('SERIAL_DILUTION_COMMIT_DISABLED');}
  await db.query('ROLLBACK TO SAVEPOINT commit_guard');await db.query('RELEASE SAVEPOINT commit_guard');
  if(!protectedCommit)throw Error('SERIAL_DILUTION_COMMIT_GUARD_FAILED');
  await db.query('ROLLBACK');
  return {requestId,collectionCode:plan.collectionCode,quantity:plan.quantity,uniqueSourceSerials:plan.quantity,uniqueReplacementSerials:plan.quantity,supplyBefore:before,supplyAfter:after,temporaryAccounting:a,temporaryConfirmation:true,commitBlocked:true,rolledBack:true,inventoryChanged:false,executed:false};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
