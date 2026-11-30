import pg from "pg";
import {randomUUID} from "node:crypto";
import {previewSandboxAllocation} from "./arenaSandboxAllocation.mjs";

const table="ajine_private.arena_sandbox_manufactured_cards";
const campaignSql='SELECT * FROM public."AJINE_Campaigns" WHERE id=$1 AND status=\'published\' FOR UPDATE';
function scheduledDue(c,now=Date.now()){
 if(!c||c.status!=="published"||c.edition_locked||c.drop_execution_id||c.drop_execution_status)return false;
 const mode=c.release_mode??(c.release_at?"scheduled":"manual");
 if(mode!=="scheduled")return false;
 const due=Date.parse(c.release_at);
 return Number.isFinite(due)&&due<=now;
}
export {scheduledDue};

export async function runScheduledSandboxManufacture(campaignId){
 if(!Number.isSafeInteger(campaignId)||campaignId<1)throw Error("DROP_CAMPAIGN_ID_INVALID");
 const url=process.env.AJINE_CAMPAIGN_DATABASE_URL;
 if(!url)throw Error("CAMPAIGN_DB_REQUIRED");
 const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:15000});
 await db.connect();
 try{
  const identity=await db.query("SELECT current_database() AS name");
  if(identity.rows[0]?.name!=="ajine_nft_postgres")throw Error("DROP_DB_INVALID");
  // Fetch and settle the commercial paid ledger BEFORE taking NFT campaign locks.
  const pre=await db.query('SELECT * FROM public."AJINE_Campaigns" WHERE id=$1 AND status=\'published\'',[campaignId]);
  const initial=pre.rows[0];
  if(!scheduledDue(initial))return {campaignId,executed:false,reason:"NOT_DUE_OR_ALREADY_EXECUTED"};
  if(initial.confirmed_paid_quantity<1||initial.reserved_quantity!==0)return {campaignId,executed:false,reason:"LEDGER_NOT_SETTLED"};
  const preview=await previewSandboxAllocation(initial); // Authenticated Stripe Beta snapshot; rejects held reservations.
  await db.query("BEGIN");
  const locked=(await db.query(campaignSql,[campaignId])).rows[0];
  if(!scheduledDue(locked)||locked.current_pool_size!==initial.current_pool_size||
     String(locked.release_at)!==String(initial.release_at)||locked.artwork!==initial.artwork||
     locked.collection_name!==initial.collection_name||
     locked.confirmed_paid_quantity!==preview.paid||locked.reserved_quantity!==0)
     throw Error("DROP_CAMPAIGN_CHANGED");
  if(!locked.artwork||typeof locked.collection_name!=="string"||!locked.collection_name.trim()||
     locked.distribution_method!=="randomized")throw Error("DROP_PRODUCT_INVALID");
  const existing=await db.query(`SELECT count(*)::int AS quantity FROM ${table} WHERE campaign_id=$1 AND archived_at IS NULL`,[campaignId]);
  if(existing.rows[0].quantity!==0)throw Error("DROP_ALREADY_MANUFACTURED");
  const executionId=randomUUID();
  for(const a of preview.allocations){
   await db.query(`INSERT INTO ${table}(product_id,campaign_id,execution_id,collection_name,artwork_id,edition_size,serial_number,purchase_slot,jingle_id,original_owner_id,order_id)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
   [randomUUID(),campaignId,executionId,locked.collection_name,locked.artwork,locked.current_pool_size,a.serialNumber,a.slot,a.jingleId,a.ownerId,a.orderId]);
  }
  const updated=await db.query('UPDATE public."AJINE_Campaigns" SET drop_execution_status=$2,drop_execution_id=$3,drop_verified_paid_quantity=$4,drop_locked_edition_size=$5,drop_executed_at=now(),drop_allocation_method=$6 WHERE id=$1',
  [campaignId,"sandbox_manufactured",executionId,preview.paid,locked.current_pool_size,"crypto-sandbox-without-replacement-v1"]);
  if(updated.rowCount!==1)throw Error("DROP_BOARD_UPDATE_FAILED");
  await db.query("COMMIT");
  return {campaignId,executed:true,paid:preview.paid,editionSize:locked.current_pool_size,executionId};
 }catch(e){await db.query("ROLLBACK").catch(()=>{});throw e;}finally{await db.end();}
}

// Web-service tick is resilient to restarts: eligibility and idempotency are stored in Postgres.
// The sandbox table must be installed by the operator before execution can succeed.
export function startArenaScheduledManufacturing(){
 if(!process.env.AJINE_CAMPAIGN_DATABASE_URL){
  console.warn("ARENA_SCHEDULED_DROP_DISABLED",JSON.stringify({reason:"CAMPAIGN_DB_REQUIRED"}));
  return;
 }
 let busy=false;
 let lastWarning="";
 const check=async()=>{
  if(busy)return;
  busy=true;
  let db;
  try{
   db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:5000});
   await db.connect();
   if((await db.query("SELECT current_database() AS name")).rows[0]?.name!=="ajine_nft_postgres")throw Error("DROP_DB_INVALID");
   const {rows}=await db.query(`SELECT id FROM public."AJINE_Campaigns"
     WHERE status='published' AND edition_locked IS NOT TRUE AND drop_execution_id IS NULL
       AND drop_execution_status IS NULL AND (release_mode='scheduled' OR (release_mode IS NULL AND release_at IS NOT NULL))
       AND release_at IS NOT NULL AND release_at<=now() ORDER BY id LIMIT 5`);
   await db.end();db=null;
   for(const row of rows){
    const outcome=await runScheduledSandboxManufacture(row.id);
    if(outcome.executed)console.info("ARENA_SANDBOX_MANUFACTURED",JSON.stringify({campaignId:row.id,paid:outcome.paid,editionSize:outcome.editionSize}));
   }
   lastWarning="";
  }catch(e){
   const code=String(e.message).slice(0,80);
   if(code!==lastWarning)console.warn("ARENA_SANDBOX_DROP_HELD",JSON.stringify({reason:code}));
   lastWarning=code;
  }finally{
   if(db)await db.end().catch(()=>{});
   busy=false;
  }
 };
 void check();
 const interval=setInterval(()=>void check(),30000);
 interval.unref?.();
}
