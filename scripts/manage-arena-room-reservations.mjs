import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {dryRunArenaRoomReservation,installArenaRoomReservationControls,runArenaRoomReservation} from '../server/arenaPairedJournalWriter.mjs';
const [mode,...args]=process.argv.slice(2);
if(!['test','mixed-test','action-test','install','reserve'].includes(mode))throw Error('USAGE: test|mixed-test|action-test EDITION_ID [COMMON_QTY] | install --apply | reserve ROOM_UUID --apply');
const testing=['test','mixed-test','action-test'].includes(mode);
if(!testing&&(args.at(-1)!=='--apply'||process.env.AJINE_CONFIRM_ARENA_ROOM_RESERVATION!=='YES'))throw Error('EXPLICIT_ROOM_RESERVATION_CONFIRMATION_REQUIRED');
if((testing&&(args.length>2||args.includes('--apply')))||(mode==='install'&&args.length!==1)||(mode==='reserve'&&args.length!==2))throw Error('ARENA_ROOM_ARGUMENTS_INVALID');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL;if(!url)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:60000});
await db.connect();
try{
 const migrations={};
 for(const [key,name] of [['pairedMigration','arena_paired_inventory_journal.sql'],['dropMigration','arena_reserved_drop.sql'],['controlsMigration','arena_room_reservation_controls.sql']])migrations[key]=await readFile(new URL('../server/migrations/'+name,import.meta.url),'utf8');
 const result=testing?await dryRunArenaRoomReservation(db,{...migrations,mixed:mode!=='test',requestGuard:mode==='action-test',editionId:Number(args[0]??2),quantity:Number(args[1]??3)}):mode==='install'?await installArenaRoomReservationControls(db,migrations):await runArenaRoomReservation(db,{roomId:args[0]});
 console.log(JSON.stringify(result));
}finally{await db.end();}
