import pg from 'pg';
import {randomUUID,randomBytes} from 'node:crypto';
import {confirmSecondChanceMacroOrder} from '../server/macro/confirmSecondChanceMacroOrder.mjs';
if(process.env.AJINE_CONFIRM_SECOND_CHANCE_ROLLBACK!=='YES'||process.argv.length!==2)throw Error('ROLLBACK_TEST_CONFIRMATION_REQUIRED');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const roomId='ROLLBACK-'+randomUUID();
const orderId='second-chance-room:'+roomId;
const count=10;
try{
 await db.connect();
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const result=await confirmSecondChanceMacroOrder(db,{roomId,count,secret:randomBytes(32).toString('hex'),dryRun:true});
 const cards=result.products.flatMap(p=>[p.baseCardRef,p.bonusCardRef]);
 if(!result.rolledBack||result.inventoryChanged||result.confirmedInventoryUnits!==0||result.productCount!==count||new Set(cards).size!==count*2||new Set(result.products.map(p=>p.secondChanceSerial)).size!==count)throw Error('ROLLBACK_TEST_RESULT_INVALID');
 await db.query('BEGIN READ ONLY');
 const {rows:[check]}=await db.query(`SELECT
  (SELECT count(*)::int FROM ajine_private.collection1_inventory_journal WHERE left(source_reference,length($1::text))=$1) journal_rows,
  (SELECT count(*)::int FROM public."AJINE_Second_Chance_Registry" WHERE macro_request_id=$2) registry_rows`,[orderId+':',orderId]);
 await db.query('COMMIT');
 if(check.journal_rows!==0||check.registry_rows!==0)throw Error('ROLLBACK_READBACK_FAILED');
 console.log(JSON.stringify({verified:true,rolledBack:true,baseCommon:count,bonusMystery:count,uniqueCards:cards.length,pairedProducts:count,temporaryAccounting:result.accounting,committedJournalRows:check.journal_rows,committedRegistryRows:check.registry_rows,inventoryChanged:false,roomDispatched:false,minted:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
