import pg from 'pg';
const fields='decision_id AS "decisionId", registration_id AS "registrationId", album_id AS "albumId", copy_number AS "copyNumber", generator_source AS source, won, rarity_tier AS "rarityTier", policy_version AS "policyVersion", original_decision_id AS "originalDecisionId"';
export function createMacroAwardPostgresStore({connectionString=process.env.AJINE_MACRO_AWARD_WRITE_DATABASE_URL,clientFactory=o=>new pg.Client(o)}={}){
 return {async transaction(fn){
  if(!connectionString)throw Error('MACRO_AWARD_WRITE_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  try{
   await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
   const check=await db.query('SELECT current_database() AS name,current_user AS identity');
   if(check.rows[0]?.name!=='ajine_nft_postgres'||check.rows[0]?.identity!=='macro_award_writer_login')throw Error('AWARD_WRITER_IDENTITY_MISMATCH');
   const one=async(sql,args=[])=>{const {rows}=await db.query(sql,args);if(rows.length>1)throw Error('AMBIGUOUS_AWARD_RECORD');return rows[0];};
   const result=await fn({
    lockRegistration:id=>db.query("SELECT pg_advisory_xact_lock(hashtextextended('macro-award:'||$1,0))",[id]),
    readVerifiedRegistration:id=>one(`SELECT registration_id AS "registrationId",album_id AS "albumId",album_copy_number AS "copyNumber",true AS "verifiedRegistration" FROM public."Abum_Registration" WHERE registration_id=$1 AND registration_status='verified'`,[id]),
    readDecision:(id,source)=>one('SELECT '+fields+' FROM ajine_private.macro_award_decisions WHERE registration_id=$1 AND generator_source=$2',[id,source]),
    distributionEnabled:async()=> (await one("SELECT distribution_enabled AS enabled FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I'"))?.enabled===true,
    readApprovedPolicy:source=>one('SELECT generator_source AS source,version,enabled,win_basis_points AS "winBasisPoints",rarity_weights AS "rarityWeights" FROM ajine_private.macro_award_policies WHERE generator_source=$1 AND enabled',[source]),
    insertDecision:r=>one('INSERT INTO ajine_private.macro_award_decisions(registration_id,album_id,copy_number,generator_source,won,rarity_tier,policy_version,original_decision_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING '+fields,[r.registrationId,r.albumId,r.copyNumber,r.source,r.won,r.rarityTier,r.policyVersion,r.originalDecisionId])
   });
   await db.query('COMMIT');return result;
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
 }};
}
