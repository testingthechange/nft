import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {dryRunReservedArenaDrop} from '../server/arenaPairedJournalWriter.mjs';
if(process.argv.length>3||process.argv.includes('--apply'))throw Error('ROLLBACK_ONLY');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!connectionString)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:60000});
await db.connect();
try{
 const pairedMigration=await readFile(new URL('../server/migrations/arena_paired_inventory_journal.sql',import.meta.url),'utf8');
 const dropMigration=await readFile(new URL('../server/migrations/arena_reserved_drop.sql',import.meta.url),'utf8');
 const controlsMigration=await readFile(new URL('../server/migrations/arena_room_reservation_controls.sql',import.meta.url),'utf8');
 console.log(JSON.stringify(await dryRunReservedArenaDrop(db,{editionId:Number(process.argv[2]??2),pairedMigration,dropMigration,controlsMigration})));
}finally{await db.end();}

