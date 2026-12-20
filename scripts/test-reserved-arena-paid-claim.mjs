import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {dryRunReservedPaidClaim,installReservedClaimCheckout} from '../server/arenaPairedJournalWriter.mjs';
const args=process.argv.slice(2),apply=args[0]==='install'&&args[1]==='--apply'&&args.length===2;
if(apply&&process.env.AJINE_CONFIRM_RESERVED_CLAIM_CHECKOUT!=='YES')throw Error('CONFIRMATION_REQUIRED');
if(!apply&&(args.length>1||args.some(x=>!/^\d+$/.test(x))))throw Error('ROLLBACK_ONLY');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!connectionString)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:60000});
const read=name=>readFile(new URL('../server/migrations/'+name+'.sql',import.meta.url),'utf8');
await db.connect();
try{
 const claimMigration=await read('arena_reserved_claim_checkout');
 if(apply)console.log(JSON.stringify(await installReservedClaimCheckout(db,claimMigration)));
 else console.log(JSON.stringify(await dryRunReservedPaidClaim(db,{editionId:Number(args[0]??2),claimMigration,pairedMigration:await read('arena_paired_inventory_journal'),dropMigration:await read('arena_reserved_drop'),controlsMigration:await read('arena_room_reservation_controls')})));
}finally{await db.end();}
