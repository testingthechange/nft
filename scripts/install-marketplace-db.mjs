// Explicit one-shot installer. No endpoint, no deploy-time execution, no demo rows.
// Run locally after providing NFT_DATABASE_URL for the AJINE NFT database.
import pg from 'pg';
import {readFile} from 'node:fs/promises';
const expected='ajine_nft_postgres';
const url=process.env.NFT_DATABASE_URL;
if(!url||!/^postgres(ql)?:\/\//.test(url)){console.error('NFT_DATABASE_URL_REQUIRED');process.exit(1);}
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:20000});
try{
 await db.connect();
 const identity=(await db.query('SELECT current_database() AS name')).rows[0]?.name;
 if(identity!==expected)throw Error('WRONG_DATABASE: expected '+expected);
 const prior=await db.query(`SELECT
  to_regclass('ajine_private.marketplace_listings') IS NOT NULL AS listings,
  to_regclass('ajine_private.marketplace_offers') IS NOT NULL AS offers,
  to_regclass('ajine_private.marketplace_email_outbox') IS NOT NULL AS outbox`);
 const already=prior.rows[0];
 if(Object.values(already).every(Boolean)){
  console.log('ALREADY_INSTALLED; database='+expected+'; tables=3');
  process.exitCode=0;
 }else{
  if(Object.values(already).some(Boolean))throw Error('PARTIAL_INSTALL_REVIEW_REQUIRED');
  if(process.env.CONFIRM_MARKETPLACE_DB_INSTALL!=='ajine_nft_postgres')throw Error('SET_CONFIRM_MARKETPLACE_DB_INSTALL=ajine_nft_postgres');
  const migration=await readFile(new URL('../sql/marketplace-private-listings-offers-outbox.sql',import.meta.url),'utf8');
  await db.query(migration);
  const check=(await db.query(`SELECT
   to_regclass('ajine_private.marketplace_listings') IS NOT NULL AS listings,
   to_regclass('ajine_private.marketplace_offers') IS NOT NULL AS offers,
   to_regclass('ajine_private.marketplace_email_outbox') IS NOT NULL AS outbox`)).rows[0];
  if(!Object.values(check).every(Boolean))throw Error('POST_INSTALL_VERIFICATION_FAILED');
  console.log('INSTALLED_AND_VERIFIED; database='+expected+'; tables=3; demo_rows=0');
 }
}catch(e){
 console.error('INSTALL_FAILED:',String(e.message).replace(/postgres(?:ql)?:\/\/[^\s]+/g,'[REDACTED]'));
 process.exitCode=1;
}finally{
 await db.end().catch(()=>{});
}
