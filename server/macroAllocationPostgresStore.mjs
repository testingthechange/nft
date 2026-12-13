import pg from 'pg';
const fields='reservation_id AS "reservationId",registration_id AS "registrationId",generator_source AS source,rarity_tier AS "rarityTier",release_id AS "releaseId",status';
export function createMacroAllocationPostgresStore({connectionString=process.env.AJINE_MACRO_ALLOCATION_DATABASE_URL,clientFactory=o=>new pg.Client(o)}={}){
 async function transaction(fn){
  if(!connectionString)throw Error('MACRO_ALLOCATION_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  try{
   await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
   const {rows}=await db.query('SELECT current_database() AS name,current_user AS identity');
   if(rows[0]?.name!=='ajine_nft_postgres'||rows[0]?.identity!=='macro_allocation_login')throw Error('ALLOCATION_IDENTITY_MISMATCH');
   const result=await fn(db);
   await db.query('COMMIT');return result;
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
 }
 return {
  transaction:fn=>transaction(db=>{
   const read=async id=>(await db.query('SELECT '+fields+' FROM ajine_private.macro_reservations WHERE request_id=$1',[id])).rows[0];
   return fn({
    lockRequest:id=>db.query("SELECT pg_advisory_xact_lock(hashtextextended('macro-request:'||$1,0))",[id]),
    readReservation:read,
    // Fail closed until the synchronized eligibility relation is implemented.
    readEligibleInventory:async()=>{
     const e=(await db.query("SELECT distribution_enabled FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I'")).rows[0];
     const {rows}=await db.query(`SELECT s.release_id AS "releaseId",s.rarity_tier AS "rarityTier",g.weight,s.lifetime_max_supply-s.reserved_count-s.confirmed_count AS available FROM ajine_private.mystery_release_supply s JOIN ajine_private.macro_release_eligibility g USING(release_id) WHERE s.edition_code='GLOBAL-MACRO-I' AND g.enabled AND g.valid_from<=clock_timestamp() AND g.valid_until>clock_timestamp() AND s.lifetime_max_supply>s.reserved_count+s.confirmed_count`);
     return {schemaVersion:'macro.eligible-inventory.v1',editionCode:'GLOBAL-MACRO-I',distributionEnabled:e?.distribution_enabled===true,candidates:rows.map(r=>({...r,available:Number(r.available)})),inventoryChanged:false,reservationAuthorized:false};
    },
    reserve:async r=>{
     await db.query('SELECT ajine_private.reserve_macro_unit($1,$2,$3,$4::uuid)',[r.requestId,r.source,r.registrationId,r.releaseId]);
     return read(r.requestId);
    }
   });
  }),
  confirm:async reservationId=>transaction(async db=>{
   const {rows}=await db.query('SELECT ajine_private.confirm_macro_unit($1::uuid) AS "assignmentRef"',[reservationId]);
   return {reservationId,assignmentRef:rows[0]?.assignmentRef};
  })
 };
}
