import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {dryRunPairedArenaJournal} from '../server/arenaPairedJournalWriter.mjs';
if(process.argv.length>4||process.argv.includes('--apply'))throw Error('ROLLBACK_ONLY');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!connectionString)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:30000});
await db.connect();
try{
 const migrationSql=await readFile(new URL('../server/migrations/arena_paired_inventory_journal.sql',import.meta.url),'utf8');
 console.log(JSON.stringify(await dryRunPairedArenaJournal(db,{editionId:Number(process.argv[2]??2),quantity:Number(process.argv[3]??2),migrationSql})));
}finally{await db.end();}
