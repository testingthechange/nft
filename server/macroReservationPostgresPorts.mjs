import pg from 'pg';

// Protected execution adapter. Database function EXECUTE grants are deliberately
// NOT created here. A dedicated login must be provisioned and reviewed first.
const valid = v => typeof v==='string' && v.trim().length>0;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createMacroReservationPostgresPorts({
 connectionString=process.env.AJINE_MACRO_RESERVATION_EXEC_DATABASE_URL,
 expectedUser='macro_reservation_executor_login',
 clientFactory=options=>new pg.Client(options)
}={}){
 async function run(fn){
  if(!connectionString)throw Error('MACRO_RESERVATION_EXEC_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  try{
   await db.query('BEGIN');
   const {rows}=await db.query('SELECT current_database() AS database,current_user AS username');
   if(rows.length!==1||rows[0].database!=='ajine_nft_postgres'||rows[0].username!==expectedUser)throw Error('MACRO_EXECUTOR_IDENTITY_MISMATCH');
   const value=await fn(db);
   await db.query('COMMIT');
   return value;
  }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
  finally{await db.end().catch(()=>{});}
 }
 return Object.freeze({
  async readExistingReservation({registrationId,source}={}){
   if(!valid(registrationId)||source!=='original_mystery')throw Error('INVALID_MACRO_RESERVATION_LOOKUP');
   return run(async db=>{
    const {rows}=await db.query(`SELECT reservation_id::text AS "reservationId",registration_id AS "registrationId",
    generator_source AS source,release_id::text AS "releaseId",rarity_tier AS "rarityTier",status
    FROM ajine_private.macro_reservations
    WHERE registration_id=$1 AND generator_source=$2 AND status IN ('reserved','confirmed')`,[registrationId,source]);
    if(rows.length>1)throw Error('MULTIPLE_MACRO_RESERVATIONS');
    return rows[0]??null;
   });
  },
  async reserveUnit({requestId,source,registrationId,releaseId}={}){
   if(!valid(requestId)||source!=='original_mystery'||!valid(registrationId)||!uuid.test(releaseId??''))throw Error('INVALID_MACRO_RESERVE_REQUEST');
   return run(async db=>{
    const {rows:ids}=await db.query('SELECT ajine_private.reserve_macro_unit($1,$2,$3,$4::uuid)::text AS id',[requestId,source,registrationId,releaseId]);
    const id=ids[0]?.id;
    if(!uuid.test(id??''))throw Error('INVALID_MACRO_RESERVATION_ID');
    const {rows}=await db.query(`SELECT reservation_id::text AS "reservationId",registration_id AS "registrationId",
      generator_source AS source,release_id::text AS "releaseId",rarity_tier AS "rarityTier",status
      FROM ajine_private.macro_reservations WHERE reservation_id=$1::uuid`,[id]);
    if(rows.length!==1||rows[0].registrationId!==registrationId||rows[0].source!==source||rows[0].releaseId!==releaseId)throw Error('MACRO_RESERVATION_IDENTITY_MISMATCH');
    return rows[0];
   });
  },
  async confirmUnit({reservationId}={}){
   if(!uuid.test(reservationId??''))throw Error('INVALID_MACRO_CONFIRM_REQUEST');
   return run(async db=>{
    const {rows}=await db.query('SELECT ajine_private.confirm_macro_unit($1::uuid)::text AS assignment',[reservationId]);
    if(rows.length!==1||!uuid.test(rows[0].assignment??''))throw Error('INVALID_MACRO_ASSIGNMENT_ID');
    return rows[0].assignment;
   });
  }
 });
}
