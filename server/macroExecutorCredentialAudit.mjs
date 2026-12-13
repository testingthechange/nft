import pg from 'pg';

// Credential-aware readiness check. Connections are read-only, use their own
// least-privilege credentials and never disclose connection strings/passwords.
const identities=Object.freeze([
 {key:'award',role:'macro_award_writer_login',env:'AJINE_MACRO_AWARD_WRITE_DATABASE_URL'},
 {key:'reservation',role:'macro_reservation_executor_login',env:'AJINE_MACRO_RESERVATION_EXEC_DATABASE_URL'},
 {key:'handoff',role:'macro_handoff_executor_login',env:'AJINE_MACRO_HANDOFF_EXEC_DATABASE_URL'}
]);
const checks=Object.freeze({
 award:[
  "has_schema_privilege(current_user,'ajine_private','USAGE')",
  "has_table_privilege(current_user,'ajine_private.macro_award_decisions','SELECT')",
  "has_column_privilege(current_user,'ajine_private.macro_award_decisions','registration_id','INSERT')",
  "has_table_privilege(current_user,'ajine_private.macro_award_policies','SELECT')",
  `has_column_privilege(current_user,'public."Abum_Registration"','registration_id','SELECT')`
 ],
 reservation:[
  "has_function_privilege(current_user,'ajine_private.reserve_macro_unit(text,text,text,uuid)','EXECUTE')",
  "has_function_privilege(current_user,'ajine_private.confirm_macro_unit(uuid)','EXECUTE')",
  "has_table_privilege(current_user,'ajine_private.macro_reservations','SELECT')"
 ],
 handoff:[
  "has_table_privilege(current_user,'ajine_private.macro_original_mint_handoffs','SELECT')",
  "has_column_privilege(current_user,'ajine_private.macro_original_mint_handoffs','state','UPDATE')",
  "has_table_privilege(current_user,'ajine_private.macro_reservations','SELECT')"
 ]
});
export async function auditMacroExecutorCredentials({
 env=process.env,
 clientFactory=options=>new pg.Client(options)
}={}){
 const report={schemaVersion:'ajine.macro-credential-preflight.v1',
  activationAuthorized:false,executionAttempted:false,inventoryChanged:false,
  identities:{},policy:{},blockers:[]};
 for(const {key,role,env:envName} of identities){
  const url=env[envName];
  if(typeof url!=='string'||!url.trim()){
   report.identities[key]={status:'missing_credentials'};
   report.blockers.push(key.toUpperCase()+'_CREDENTIALS_MISSING');
   continue;
  }
  const db=clientFactory({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:12000});
  let connected=false,transaction=false;
  try{
   await db.connect();connected=true;
   await db.query('BEGIN READ ONLY');transaction=true;
   const {rows}=await db.query('SELECT current_database() AS db,current_user AS role');
   if(rows.length!==1||rows[0].db!=='ajine_nft_postgres'||rows[0].role!==role)throw Error('IDENTITY_MISMATCH');
   // Each boolean is evaluated with CURRENT_USER, never the installer.
   const {rows:priv}=await db.query('SELECT '+checks[key].map((s,i)=>s+' AS p'+i).join(','));
   if(priv.length!==1||checks[key].some((_,i)=>priv[0]['p'+i]!==true))throw Error('REQUIRED_PRIVILEGE_MISSING');
   report.identities[key]={status:'verified'};
   if(key==='award'){
    const {rows:policies}=await db.query(`SELECT generator_source,version,enabled,win_basis_points,rarity_weights
      FROM ajine_private.macro_award_policies WHERE generator_source='original_mystery' ORDER BY version`);
    if(policies.length===0){
     report.policy={status:'no_original_policy'};
     report.blockers.push('ORIGINAL_POLICY_MISSING');
    }else if(policies.filter(p=>p.enabled===true).length!==1){
     report.policy={status:'no_unique_enabled_original_policy',configured:policies.length};
     report.blockers.push('ORIGINAL_POLICY_NOT_APPROVED');
    }else{
     const policy=policies.find(p=>p.enabled===true);
     report.policy={status:'configured',version:policy.version,winBasisPoints:policy.win_basis_points,rarityWeights:policy.rarity_weights};
    }
   }
   await db.query('COMMIT');transaction=false;
  }catch(error){
   report.identities[key]={status:'failed'};
   report.blockers.push(key.toUpperCase()+'_IDENTITY_OR_PRIVILEGE_FAILED');
   if(transaction)await db.query('ROLLBACK').catch(()=>{});
  }finally{if(connected)await db.end().catch(()=>{});}
 }
 report.status=report.blockers.length?'blocked':'credential_and_policy_checks_passed';
 return report;
}
