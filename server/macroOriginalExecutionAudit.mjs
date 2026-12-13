import pg from 'pg';

// Read-only production readiness check. No role creation, credentials,
// inventory mutation, generator draws or worker startup.
export async function auditMacroOriginalExecution({
 connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,
 clientFactory=options=>new pg.Client(options)
}={}){
 if(!connectionString)throw Error('MACRO_AUDIT_DATABASE_REQUIRED');
 const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
 await db.connect();
 try{
  await db.query('BEGIN READ ONLY');
  const {rows:database}=await db.query('SELECT current_database() AS name');
  if(database.length!==1||database[0].name!=='ajine_nft_postgres')throw Error('MACRO_AUDIT_DATABASE_MISMATCH');
  const {rows:roles}=await db.query(`SELECT rolname,rolcanlogin FROM pg_roles
   WHERE rolname IN ('macro_award_writer_login','macro_reservation_executor_login','macro_handoff_executor_login')`);
  const roleMap=new Map(roles.map(r=>[r.rolname,r]));
  const {rows:objects}=await db.query(`SELECT
   to_regclass('ajine_private.macro_award_policies') IS NOT NULL AS policies,
   to_regclass('ajine_private.macro_award_decisions') IS NOT NULL AS decisions,
   to_regclass('ajine_private.macro_original_mint_handoffs') IS NOT NULL AS handoffs,
   to_regclass('ajine_private.mystery_release_supply') IS NOT NULL AS supply`);
  const {rows:privileges}=await db.query(`SELECT
   has_function_privilege('macro_reservation_executor_login',
    'ajine_private.reserve_macro_unit(text,text,text,uuid)','EXECUTE') AS reserve,
   has_function_privilege('macro_reservation_executor_login',
    'ajine_private.confirm_macro_unit(uuid)','EXECUTE') AS confirm,
   has_table_privilege('macro_handoff_executor_login',
    'ajine_private.macro_original_mint_handoffs','SELECT') AS queue_select`);
  const {rows:edition}=await db.query(`SELECT edition_code,distribution_enabled FROM
   ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I'`);
  const {rows:counts}=await db.query(`SELECT
   (SELECT count(*)::int FROM ajine_private.macro_original_mint_handoffs) AS queued,
   (SELECT count(*)::int FROM ajine_private.macro_reservations WHERE status='confirmed') AS confirmed`);
  const blockers=[];
  for(const name of ['macro_award_writer_login','macro_reservation_executor_login','macro_handoff_executor_login']){
   const r=roleMap.get(name);
   if(!r)blockers.push(name+':MISSING');
   else if(r.rolcanlogin!==true)blockers.push(name+':NOLOGIN');
  }
  const obj=objects[0]??{};
  for(const name of ['policies','decisions','handoffs','supply'])if(obj[name]!==true)blockers.push('TABLE_'+name.toUpperCase()+'_MISSING');
  const grants=privileges[0]??{};
  for(const name of ['reserve','confirm','queue_select'])if(grants[name]!==true)blockers.push('GRANT_'+name.toUpperCase()+'_MISSING');
  if(edition.length!==1)blockers.push('EDITION_MISSING');
  if(edition[0]?.distribution_enabled!==true)blockers.push('DISTRIBUTION_DISABLED');
  // Deliberately avoid asserting that supplied database connection strings
  // correspond to scoped principals; only an authenticated connection can prove it.
  await db.query('COMMIT');
  return Object.freeze({schemaVersion:'ajine.macro-original-preflight.v1',
   status:blockers.length?'blocked':'database_prerequisites_present',
   activationAuthorized:false,inventoryChanged:false,liveExecutionAttempted:false,
   roles:Object.fromEntries([...roleMap].map(([name,r])=>[name,{canLogin:r.rolcanlogin}])),
   blockers,queued:Number(counts[0]?.queued??0),confirmed:Number(counts[0]?.confirmed??0)});
 }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
 finally{await db.end().catch(()=>{});}
}
