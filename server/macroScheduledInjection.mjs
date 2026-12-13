import {createHash} from 'node:crypto';
import {connectMacroExecutor} from './macroExecutorConnection.mjs';

let running = false;
let timer;

export async function readDueMacroInjections(client) {
 const {rows} = await client.query(`
  SELECT *
  FROM public."AJINE_Macro_Allocation_Requests"
  WHERE scheduler_enabled IS TRUE
    AND executed_at IS NULL
    AND scheduled_injection_at <= now()
    AND allocation_status = 'draft'
  ORDER BY scheduled_injection_at, id
 `);
 return rows;
}

export async function executeScheduledInjection(client, request) {
 const hex = createHash('sha256')
  .update(JSON.stringify([
   request.edition_code, request.request_code
  ])).digest('hex').slice(0,32);

 const eventId = [
  hex.slice(0,8), hex.slice(8,12),
  hex.slice(12,16), hex.slice(16,20),
  hex.slice(20)
 ].join('-');

 await client.query('BEGIN');

 try {
  await client.query(
   'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
   [eventId]
  );

  const due = await readDueMacroInjections(client);
  const current = due.find(r => r.id === request.id);

  if (!current) {
   await client.query('ROLLBACK');
   return {executed:false, reason:'NOT_DUE'};
  }

  if (current.edition_code !== 'GLOBAL-MACRO-I' ||
      current.rarity_tier !== 'Common' ||
      current.source_collection_code !== 'STREET-PHARAOHS' ||
      current.collection_code === 'STREET-PHARAOHS' ||
      String(current.confirmed_inventory_qty) !== '0' ||
      current.macro_transfer_ref != null ||
      current.request_code !== request.request_code ||
      current.edition_code !== request.edition_code) {
   throw Error('INVALID_SCHEDULED_REQUEST');
  }

  const {rows:[approval]} = await client.query(`
   SELECT source_release, collection_code, quantity,
          releases, blueprint_digest
   FROM ajine_private.macro_allocation_approvals
   WHERE event_id=$1
     AND collection_code=$2
     AND quantity=$3
  `, [
   eventId, current.collection_code,
   current.requested_inventory_qty
  ]);

  if (!approval) {
   await client.query('ROLLBACK');
   return {executed:false, reason:'APPROVAL_REQUIRED'};
  }

  const {rows:[root]} = await client.query(`
   SELECT edition_code,rarity_tier
   FROM ajine_private.mystery_release_supply
   WHERE release_id=$1
  `,[approval.source_release]);

  if (root?.edition_code !== current.edition_code ||
      root?.rarity_tier !== 'Common') {
   throw Error('APPROVED_ROOT_MISMATCH');
  }

  
  const {rows:liveBlueprint} = await client.query(`
   SELECT r.id::text AS release_id,
          ch.character_code,
          r.rarity_tier AS collection_rarity,
          r.lifetime_max_supply AS quantity,
          r.status,
          r.distribution_enabled
   FROM public."AJINE_Master_Releases" r
   JOIN public."AJINE_Characters" ch
     ON ch.id=r.character
   JOIN public."AJINE_Master_Collections" c
     ON c.id=ch.master_collection
   WHERE c.id=$1
     AND c.collection_code=$2
     AND c.status='draft'
     AND c.distribution_enabled=false
  `,[current.master_collection,current.collection_code]);

  const normalize = rows => rows.map(r=>({
   release_id:String(r.release_id),
   character_code:r.character_code,
   collection_rarity:r.collection_rarity,
   quantity:Number(r.quantity)
  })).sort((a,b)=>a.release_id.localeCompare(b.release_id));

  if (!liveBlueprint.length ||
      liveBlueprint.some(r=>
       r.status!=='draft' ||
       r.distribution_enabled!==false) ||
      JSON.stringify(normalize(liveBlueprint)) !==
      JSON.stringify(normalize(approval.releases)) ||
      liveBlueprint.reduce((sum,r)=>
       sum+Number(r.quantity),0) !==
      Number(current.requested_inventory_qty)) {
   throw Error('LIVE_BLUEPRINT_MISMATCH');
  }

  console.log('[MACRO BLUEPRINT VERIFIED]',
   current.collection_code,
   liveBlueprint.length,
   Number(current.requested_inventory_qty));


  if (process.env.AJINE_MACRO_EXECUTION_ENABLED !== 'YES') {
   await client.query('ROLLBACK');

   return {
    executed:false,
    schedulerReleaseReady:true,
    collection:current.collection_code,
    releases:liveBlueprint.length,
    units:Number(current.requested_inventory_qty),
    inventoryChanged:false
   };
  }

const {rows:[result]} = await client.query(`
   SELECT ajine_private.execute_approved_macro_batch(
    $1::uuid,$2::uuid,$3::text,$4::jsonb,$5::text
   ) AS quantity
  `, [
   eventId,
   approval.source_release,
   approval.collection_code,
   JSON.stringify(approval.releases),
   approval.blueprint_digest
  ]);

  if (String(result.quantity) !==
      String(current.requested_inventory_qty)) {
   throw Error('EXECUTION_QUANTITY_MISMATCH');
  }

  const completion = await client.query(`
   UPDATE public."AJINE_Macro_Allocation_Requests"
   SET executed_at=now(),
       confirmed_inventory_qty=$5,
       macro_transfer_ref=$6,
       allocation_status='confirmed'
   WHERE id=$1
     AND executed_at IS NULL
     AND scheduler_enabled IS TRUE
     AND scheduled_injection_at <= now()
     AND allocation_status='draft'
     AND request_code=$2
     AND edition_code=$3
     AND collection_code=$4
     AND requested_inventory_qty=$5
     AND rarity_tier='Common'
     AND source_collection_code='STREET-PHARAOHS'
     AND confirmed_inventory_qty=0
     AND macro_transfer_ref IS NULL
  `, [
   current.id,current.request_code,
   current.edition_code,current.collection_code,
   current.requested_inventory_qty,eventId
  ]);

  if (completion.rowCount !== 1) {
   throw Error('COMPLETION_WRITE_FAILED');
  }

  await client.query('COMMIT');

  return {
   executed:true,
   eventId,
   quantity:Number(result.quantity)
  };
 } catch(error) {
  await client.query('ROLLBACK');
  throw error;
 }
}

export function startMacroScheduledInjection() {
 if (timer) return;

 async function tick() {
  if (running) return;
  running = true;
  let client;

  try {
   client = await connectMacroExecutor();

   for (const request of await readDueMacroInjections(client)) {
    try {
     
     
     const result = await executeScheduledInjection(client,request);

     console.log('[MACRO SCHEDULER]',request.request_code,result);
    } catch(error) {
     console.error('[MACRO SCHEDULER]',request.request_code,error.message);
    }
   }
  } catch(error) {
   console.error('[MACRO SCHEDULER]',error.message);
  } finally {
   if (client) await client.end().catch(()=>{});
   running = false;
  }
 }

 timer = setInterval(()=>void tick(),30000);
 timer.unref();
 void tick();
}
