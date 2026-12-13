import pg from 'pg';

// Read-only queue polling through the same restricted identity as the handoff
// store. This function cannot mutate supply or process awards by itself.
export function createMacroHandoffQueueReader({
 connectionString=process.env.AJINE_MACRO_HANDOFF_EXEC_DATABASE_URL,
 clientFactory=options=>new pg.Client(options),
 expectedUser='macro_handoff_executor_login'
}={}){
 return async function readQueued({limit=10}={}){
  if(!Number.isSafeInteger(limit)||limit<1||limit>25)throw Error('INVALID_HANDOFF_QUEUE_LIMIT');
  if(!connectionString)throw Error('MACRO_HANDOFF_EXEC_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  try{
   await db.query('BEGIN READ ONLY');
   const {rows:identity}=await db.query('SELECT current_database() AS database,current_user AS username');
   if(identity.length!==1||identity[0].database!=='ajine_nft_postgres'||identity[0].username!==expectedUser)throw Error('MACRO_HANDOFF_EXECUTOR_IDENTITY_MISMATCH');
   const {rows}=await db.query(`SELECT registration_id AS "registrationId"
     FROM ajine_private.macro_original_mint_handoffs
     WHERE state IN ('pending','held')
     ORDER BY created_at,registration_id LIMIT $1`,[limit]);
   await db.query('COMMIT');
   return rows.map(r=>r.registrationId);
  }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
  finally{await db.end().catch(()=>{});}
 };
}

// Deliberately fail-closed. A caller must wire a real processor, all its trusted
// ports, approved policy and the scoped DB identities before starting a timer.
export function createMacroHandoffWorker({
 readQueued,processHandoff,
 enabled=process.env.AJINE_MACRO_HANDOFF_WORKER_ENABLED==='true',
 executeEnabled=process.env.AJINE_MACRO_ORIGINAL_EXECUTION_ENABLED==='YES',
 batchSize=10,intervalMs=30000,
 setIntervalFn=setInterval,clearIntervalFn=clearInterval,
 onResult=()=>{},onError=()=>{}
}={}){
 if(typeof readQueued!=='function'||typeof processHandoff!=='function')throw Error('MACRO_WORKER_PORTS_REQUIRED');
 if(!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>25)throw Error('INVALID_MACRO_WORKER_BATCH_SIZE');
 if(!Number.isSafeInteger(intervalMs)||intervalMs<10000)throw Error('INVALID_MACRO_WORKER_INTERVAL');
 let busy=false,timer=null;
 async function tick(){
  if(!enabled||!executeEnabled)return {status:'disabled',processed:0};
  if(busy)return {status:'busy',processed:0};
  busy=true;
  let processed=0,errors=0;
  try{
   const ids=await readQueued({limit:batchSize});
   if(!Array.isArray(ids)||ids.length>batchSize||new Set(ids).size!==ids.length||ids.some(x=>typeof x!=='string'||!x.trim()))throw Error('INVALID_MACRO_QUEUE_BATCH');
   for(const registrationId of ids){
    try{
     const result=await processHandoff({registrationId});
     processed++;
     onResult({registrationId,status:result?.status??'unknown'});
    }catch(error){errors++;onError({registrationId,error});}
   }
   return {status:'processed',processed,errors};
  }catch(error){onError({error});return {status:'error',processed,errors:errors+1};}
  finally{busy=false;}
 }
 return Object.freeze({
  tick,
  start(){
   if(!enabled||!executeEnabled)return {status:'disabled'};
   if(timer)return {status:'already_started'};
   timer=setIntervalFn(()=>void tick(),intervalMs);
   if(typeof timer?.unref==='function')timer.unref();
   return {status:'started'};
  },
  stop(){if(timer){clearIntervalFn(timer);timer=null;}return {status:'stopped'};}
 });
}
