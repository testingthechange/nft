import pg from 'pg';
import {readFile} from 'node:fs/promises';
const apply=process.argv.includes('--apply');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!connectionString)throw Error('CAMPAIGN_DB_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:30000});
try{
 await db.connect();
 await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(apply){
  if(process.env.AJINE_CONFIRM_SECOND_CHANCE_INSTALL!=='YES')throw Error('CONFIRMATION_REQUIRED');
  await db.query('LOCK TABLE ajine_private.mystery_release_supply, ajine_private.mystery_distribution_ledger IN ACCESS EXCLUSIVE MODE');
 }
 const inspect=async()=>(await db.query(`SELECT
 to_regprocedure('ajine_private.reserve_second_chance_mystery_card(text,uuid,uuid)') IS NOT NULL AS fn,
 EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='ajine_private' AND table_name='mystery_distribution_ledger' AND column_name='second_chance_id') AS sc,
 EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='ajine_private' AND table_name='mystery_distribution_ledger' AND column_name='original_allocation_id') AS orig`)).rows[0];
 const before=await inspect();
 const edition=(await db.query("SELECT lifetime_max_supply::text AS capacity,distribution_enabled FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I'")).rows[0];
 if(!edition||edition.capacity!=='40000000'||edition.distribution_enabled)throw Error('EDITION_NOT_READY_OR_ACTIVE');
 const installed=Object.values(before).every(Boolean);
 if(!installed&&Object.values(before).some(Boolean))throw Error('PARTIAL_SCHEMA');
 const counts=(await db.query('SELECT (SELECT count(*) FROM ajine_private.mystery_release_supply)::text AS releases,(SELECT count(*) FROM ajine_private.mystery_distribution_ledger)::text AS allocations')).rows[0];
 const ready=!installed&&counts.releases==='0'&&counts.allocations==='0';
 console.log(JSON.stringify({apply,before,counts,ready,distributionActive:false}));
 if(apply&&!installed){
  if(!ready)throw Error('RECONCILIATION_REQUIRED');
  const sql=(await readFile(new URL('../server/migrations/mystery_second_chance_allocation.sql',import.meta.url),'utf8')).trim();
  if(!sql.startsWith('BEGIN;')||!sql.endsWith('COMMIT;'))throw Error('MIGRATION_FORMAT');
  await db.query(sql.slice(6,-7));
  if(!Object.values(await inspect()).every(Boolean))throw Error('READBACK_FAILED');
 }
 await db.query('COMMIT');
 console.log(apply||installed?'PASS Second Chance schema installed and verified; distribution disabled':'DRY_RUN_ONLY');
}catch(e){await db.query('ROLLBACK').catch(()=>{});console.error(String(e.message).replace(/postgres(?:ql)?:\/\/[^\s]+/g,'[REDACTED]'));process.exitCode=1;}
finally{await db.end().catch(()=>{});}
