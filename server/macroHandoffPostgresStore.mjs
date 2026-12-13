import pg from 'pg';

// Persistent queue lock and completion writer. The only mutation is the handoff
// lifecycle; mystery inventory is controlled by the separate Macro SQL functions.
// Requires a dedicated DB login with reviewed, narrow table permissions.
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
export function createMacroHandoffPostgresStore({
 connectionString=process.env.AJINE_MACRO_HANDOFF_EXEC_DATABASE_URL,
 expectedUser='macro_handoff_executor_login',
 clientFactory=options=>new pg.Client(options)
}={}){
 let active=null;
 return Object.freeze({
  async withLockedHandoff(registrationId,callback){
   if(!nonempty(registrationId)||typeof callback!=='function')throw Error('HANDOFF_LOCK_REQUEST_REQUIRED');
   if(!connectionString)throw Error('MACRO_HANDOFF_EXEC_DB_REQUIRED');
   if(active)throw Error('HANDOFF_STORE_BUSY');
   const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:15000});
   await db.connect();
   try{
    await db.query('BEGIN');
    const {rows:check}=await db.query('SELECT current_database() AS database,current_user AS username');
    if(check.length!==1||check[0].database!=='ajine_nft_postgres'||check[0].username!==expectedUser)throw Error('MACRO_HANDOFF_EXECUTOR_IDENTITY_MISMATCH');
    const {rows}=await db.query(`SELECT registration_id AS "registrationId",album_id AS "albumId",
      copy_number AS "copyNumber",purchase_mode AS "purchaseMode",state
      FROM ajine_private.macro_original_mint_handoffs
      WHERE registration_id=$1 FOR UPDATE`,[registrationId]);
    if(rows.length>1)throw Error('DUPLICATE_MACRO_HANDOFF');
    active={db,registrationId,completed:false};
    const result=await callback(rows[0]??null);
    await db.query('COMMIT');
    return result;
   }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
   finally{active=null;await db.end().catch(()=>{});}
  },
  async markCompleted({registrationId,assignmentRef}={}){
   if(!active||active.registrationId!==registrationId||active.completed)throw Error('HANDOFF_LOCK_REQUIRED');
   if(!nonempty(assignmentRef)||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assignmentRef))throw Error('CONFIRMED_ASSIGNMENT_REQUIRED');
   // Completion is impossible unless this exact registration's original mystery
   // was confirmed by the authoritative Macro ledger.
   const {rows}=await active.db.query(`UPDATE ajine_private.macro_original_mint_handoffs h
      SET state='completed',updated_at=clock_timestamp()
      WHERE h.registration_id=$1 AND h.state IN ('pending','held')
       AND EXISTS (
        SELECT 1 FROM ajine_private.macro_reservations m
        WHERE m.registration_id=h.registration_id
         AND m.generator_source='original_mystery'
         AND m.status='confirmed'
         AND m.assignment_ref=$2::uuid
       )
      RETURNING h.registration_id`,[registrationId,assignmentRef]);
   if(rows.length!==1||rows[0].registration_id!==registrationId)throw Error('MACRO_HANDOFF_CONFIRMATION_MISMATCH');
   active.completed=true;
  }
 });
}
