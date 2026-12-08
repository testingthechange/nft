// Install the reviewed Commercial-only publication Pending trigger.
// Default mode is preflight only. This script never reads NFT_DATABASE_URL.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import pg from 'pg';

const apply=process.argv.includes('--apply');
const localTest=process.argv.includes('--local-test');
const connectionString=process.env.AJINE_COMMERCIAL_DATABASE_URL;
if(!connectionString)throw Error('AJINE_COMMERCIAL_DATABASE_URL_REQUIRED');
if(apply&&process.env.AJINE_CONFIRM_COMMERCIAL_PENDING_INSTALL!=='YES')throw Error('EXPLICIT_INSTALL_CONFIRMATION_REQUIRED');
const uri=new URL(connectionString);
const dbName=decodeURIComponent(uri.pathname.replace(/^\//,''));
if(localTest){
 if(dbName!=='ajine_pr317_test'||!['localhost','127.0.0.1','::1'].includes(uri.hostname))throw Error('LOCAL_TEST_DATABASE_REQUIRED');
}else if(dbName!=='directus_h9v5'){
 throw Error('COMMERCIAL_DATABASE_IDENTITY_MISMATCH');
}
const client=new pg.Client({connectionString,connectionTimeoutMillis:12000});
try{
 await client.connect();
 const identity=await client.query(`SELECT current_database() AS database,
  to_regclass('public.player_manifests') IS NOT NULL AS commercial_present,
  to_regclass('public.orders') IS NOT NULL AS orders_present,
  to_regclass('public.ajine_album_arena_orders') IS NOT NULL AS arena_orders_present,
  to_regclass('public.ajine_album_arena_checkout_attempts') IS NOT NULL AS attempts_present,
  to_regclass('public."AJINE_Album_Campaigns"') IS NOT NULL AS nft_campaign_present`);
 const row=identity.rows[0];
 if(row.database!==dbName||!row.commercial_present||!row.orders_present||!row.arena_orders_present||!row.attempts_present||row.nft_campaign_present)throw Error('COMMERCIAL_SCHEMA_PREFLIGHT_FAILED');
 if(!apply){
  console.log(JSON.stringify({preflight:'PASS',database:dbName,apply:false,existingItemsChanged:false}));
  process.exitCode=0;
 }else{
  const sql=await readFile(fileURLToPath(new URL('../server/migrations/commercial_publication_pending.sql',import.meta.url)),'utf8');
  await client.query(sql);
  const verified=await client.query(`SELECT count(*)::int AS total FROM pg_trigger
   WHERE tgrelid='public.player_manifests'::regclass AND tgname='ajine_commercial_publication_pending'
   AND tgenabled IN ('O','A') AND NOT tgisinternal`);
  if(verified.rows[0].total!==1)throw Error('TRIGGER_INSTALL_VERIFICATION_FAILED');
  console.log(JSON.stringify({install:'PASS',database:dbName,triggerEnabled:true,existingItemsChanged:false}));
 }
}finally{
 await client.end();
}
