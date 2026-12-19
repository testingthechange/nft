import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {dryRunArenaStandardAuthority} from '../server/arenaStandardCheckoutAuthority.mjs';
if(process.argv.length>3||process.argv.includes('--apply'))throw Error('ROLLBACK_ONLY');
if(!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:30000});
await db.connect();
try{const migrationSql=await readFile(new URL('../server/migrations/arena_standard_checkout_authority.sql',import.meta.url),'utf8');console.log(JSON.stringify(await dryRunArenaStandardAuthority(db,{editionId:Number(process.argv[2]??2),migrationSql})));}finally{await db.end();}
