import pg from 'pg';
import {prepareLiveDilutionArtwork,executeLiveSerialDilution} from '../server/executeLiveSerialDilution.mjs';
const requestId=Number(process.argv[2]),apply=process.argv.includes('--apply');
if(!Number.isSafeInteger(requestId)||requestId<1||process.argv.slice(3).some(a=>a!=='--apply')||
 (apply&&(process.env.AJINE_CONFIRM_LIVE_SERIAL_DILUTION!=='YES'||process.env.AJINE_CONFIRM_DILUTION_CONSUMERS_DEPLOYED!=='YES')))throw Error('LIVE_SERIAL_DILUTION_CONFIRMATION_REQUIRED');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
const token=process.env.AJINE_DIRECTUS_TOKEN||process.env.DIRECTUS_TOKEN;
if(!connectionString||!token)throw Error('NFT_DB_AND_DIRECTUS_TOKEN_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:7000,statement_timeout:60000});
try{
 await db.connect();
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 if(!(await db.query("SELECT to_regclass('ajine_private.dilution_artwork_snapshots') IS NOT NULL AS ok")).rows[0]?.ok)throw Error('LIVE_DILUTION_SCHEMA_REQUIRED');
 const prepared=await prepareLiveDilutionArtwork(db,{requestId,token});
 console.log(JSON.stringify(await executeLiveSerialDilution(db,{requestId,prepared,apply})));
}finally{await db.end();}
