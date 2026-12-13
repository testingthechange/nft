import pg from 'pg';
import {readFile} from 'node:fs/promises';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_MACRO_DILUTER_INSTALL!=='YES')throw Error('CONFIRMATION_REQUIRED');
if(!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('DATABASE_URL_REQUIRED');
const client=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL});
await client.connect();
try{
 await client.query('BEGIN');
 await client.query("SET LOCAL lock_timeout='10s'");
 const {rows:[identity]}=await client.query('SELECT current_database() AS db,current_user AS owner');
 if(identity.db!=='ajine_nft_postgres'||identity.owner!=='ajine_nft_postgres_user')throw Error('PRODUCTION_IDENTITY_MISMATCH');
 await client.query('LOCK TABLE ajine_private.mystery_release_supply,ajine_private.macro_edition_budget,ajine_private.macro_rarity_budget IN ACCESS EXCLUSIVE MODE');
 const {rows:[state]}=await client.query(`SELECT
 (SELECT count(*) FROM ajine_private.mystery_release_supply) AS releases,
 (SELECT count(*) FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I' AND lifetime_max_supply=40000000 AND NOT distribution_enabled) AS edition,
 (SELECT count(*) FROM ajine_private.macro_rarity_budget WHERE edition_code='GLOBAL-MACRO-I' AND provisioned=0) AS tiers,
 (SELECT sum(capacity) FROM ajine_private.macro_rarity_budget WHERE edition_code='GLOBAL-MACRO-I') AS capacity,
 to_regclass('ajine_private.macro_root_releases') IS NULL AS clean`);
 if(state.releases!=='0'||state.edition!=='1'||state.tiers!=='10'||state.capacity!=='40000000'||!state.clean)throw Error('PRODUCTION_PREFLIGHT_FAILED');
 const files=['macro_diluter_v2.sql','macro_dilution_batches.sql','macro_root_edition_binding.sql','macro_root_enforcement.sql','macro_allocation_approval.sql','macro_role_boundary_local.sql','macro_executor_read_local.sql'];
 for(const file of files){
  let sql=await readFile(new URL('../server/migrations/'+file,import.meta.url),'utf8');
  sql=sql.replace(/^BEGIN;$/m,'').replace(/^COMMIT;$/m,'');
  if(file.endsWith('_local.sql'))sql=sql.replaceAll('ajine_macro_v2_test','ajine_nft_postgres').replaceAll('macro_test_approver','macro_prod_approver').replaceAll('macro_test_executor','macro_prod_executor');
  await client.query(sql);
 }
 await client.query(`REVOKE INSERT ON ajine_private.macro_allocation_approvals FROM macro_prod_approver;
 GRANT INSERT(event_id,source_release,collection_code,quantity,releases,blueprint_digest) ON ajine_private.macro_allocation_approvals TO macro_prod_approver;`);
 const {rows:[after]}=await client.query(`SELECT (SELECT count(*) FROM ajine_private.mystery_release_supply) AS releases,
 (SELECT distribution_enabled FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I') AS active,
 (SELECT sum(provisioned) FROM ajine_private.macro_rarity_budget WHERE edition_code='GLOBAL-MACRO-I') AS provisioned`);
 if(after.releases!=='0'||after.active!==false||after.provisioned!=='0')throw Error('INSTALL_INVARIANT_FAILED');
 await client.query(apply?'COMMIT':'ROLLBACK');
 console.log(JSON.stringify({validated:true,installed:apply,inventoryChanged:false,distributionActive:false,runtimeCredentialsConfigured:false}));
}catch(e){await client.query('ROLLBACK');throw e;}finally{await client.end();}
