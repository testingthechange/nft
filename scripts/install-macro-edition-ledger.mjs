// Guarded, dry-run-first installation. Never auto-activates distribution.
import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {validateEdition} from '../server/macroEditionOne.mjs';
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL;
const apply=process.argv.includes('--apply');
if(!url||!/^postgres(ql)?:\/\//.test(url))throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const edition=validateEdition();
const schemaQuery=`SELECT
 to_regclass('ajine_private.mystery_release_supply') IS NOT NULL AS supply,
 to_regclass('ajine_private.mystery_distribution_ledger') IS NOT NULL AS ledger,
 to_regclass('ajine_private.macro_edition_budget') IS NOT NULL AS edition_budget,
 to_regclass('ajine_private.macro_rarity_budget') IS NOT NULL AS rarity_budget,
 to_regclass('ajine_private.macro_inventory_status') IS NOT NULL AS inventory_view,
 to_regprocedure('ajine_private.reserve_mystery_card(text,text,text,text,uuid,text)') IS NOT NULL AS original_reserve,
 to_regprocedure('ajine_private.reserve_second_chance_mystery_card(text,uuid,uuid)') IS NOT NULL AS second_chance_reserve`;
let transaction=false;
try{
 await db.connect();
 await db.query('BEGIN'); transaction=true;
 const name=(await db.query('SELECT current_database() AS name')).rows[0].name;
 if(name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 if(apply){
  if(process.env.AJINE_CONFIRM_MACRO_LEDGER_INSTALL!=='YES')throw Error('AJINE_CONFIRM_MACRO_LEDGER_INSTALL=YES_REQUIRED');
  await db.query('LOCK TABLE ajine_private.mystery_release_supply IN ACCESS EXCLUSIVE MODE');
  await db.query('LOCK TABLE ajine_private.mystery_distribution_ledger IN ACCESS EXCLUSIVE MODE');
 }else{
  await db.query('SET TRANSACTION READ ONLY');
 }
 const schema=(await db.query(schemaQuery)).rows[0];
 if(!schema.supply||!schema.ledger||!schema.original_reserve)throw Error('BASE_MYSTERY_LEDGER_NOT_READY');
 const live=(await db.query(`SELECT (SELECT count(*) FROM ajine_private.mystery_release_supply)::text AS releases,
 (SELECT count(*) FROM ajine_private.mystery_distribution_ledger)::text AS allocations`)).rows[0];
 const already=!!schema.edition_budget;
 if(already!==!!schema.rarity_budget||already!==!!schema.inventory_view)throw Error('PARTIAL_MACRO_SCHEMA_REVIEW_REQUIRED');
 if(already){
  const rows=(await db.query(`SELECT rarity_tier,capacity::text AS capacity,provisioned::text AS provisioned FROM ajine_private.macro_rarity_budget WHERE edition_code=$1 ORDER BY rarity_tier`,[edition.editionCode])).rows;
  const e=(await db.query(`SELECT lifetime_max_supply::text AS capacity,distribution_enabled FROM ajine_private.macro_edition_budget WHERE edition_code=$1`,[edition.editionCode])).rows[0];
  if(!e||e.capacity!==String(edition.total)||e.distribution_enabled||rows.length!==edition.tiers.length)throw Error('EDITION_READBACK_CONFLICT');
  for(const t of edition.tiers){
   const row=rows.find(x=>x.rarity_tier===t.rarity);
   if(!row||row.capacity!==String(t.capacity))throw Error('RARITY_BUDGET_CONFLICT '+t.rarity);
  }
 }
 const readyForApply=!already&&live.releases==='0'&&live.allocations==='0';
 console.log(JSON.stringify({database:name,apply,schema,live,edition:edition.editionCode,lifetimeMax:edition.total,readyForApply,distributionActive:false}));
 if(apply&&!already){
  if(!readyForApply)throw Error('EXISTING_DATA_RECONCILIATION_REQUIRED');
  const sql=await readFile(new URL('../server/migrations/macro_edition_budget.sql',import.meta.url),'utf8');
  // Keep inspection locks and migration in one transaction: no check/apply race.
  const statement=sql.trim().replace(/^BEGIN;\\s*/i,'').replace(/\\s*COMMIT;\\s*$/i,'');
  if(statement===sql.trim()||!statement.includes('CREATE TABLE ajine_private.macro_edition_budget'))throw Error('UNEXPECTED_MIGRATION_FORMAT');
  await db.query(statement);
  const after=(await db.query(schemaQuery)).rows[0];
  if(!after.edition_budget||!after.rarity_budget||!after.inventory_view)throw Error('INSTALL_READBACK_MISSING');
  const rows=(await db.query(`SELECT rarity_tier,capacity::text AS capacity FROM ajine_private.macro_rarity_budget WHERE edition_code=$1`,[edition.editionCode])).rows;
  for(const t of edition.tiers)if(!rows.some(x=>x.rarity_tier===t.rarity&&x.capacity===String(t.capacity)))throw Error('INSTALL_RARITY_CONFLICT '+t.rarity);
  const active=(await db.query(`SELECT distribution_enabled FROM ajine_private.macro_edition_budget WHERE edition_code=$1`,[edition.editionCode])).rows[0];
  if(!active||active.distribution_enabled)throw Error('UNEXPECTED_ACTIVATION');
  console.log('PASS macro edition budget installed, readback verified; distribution disabled');
 }else if(already)console.log('PASS existing edition budget verified; no changes');
 else console.log('DRY_RUN_ONLY: no database changes');
 await db.query('COMMIT');transaction=false;
}catch(err){
 if(transaction)await db.query('ROLLBACK').catch(()=>{});
 console.error('MACRO_LEDGER_INSTALL_FAILED:',String(err.message).replace(/postgres(?:ql)?:\/\/[^\s]+/g,'[REDACTED]'));
 process.exitCode=1;
}finally{await db.end().catch(()=>{});}
