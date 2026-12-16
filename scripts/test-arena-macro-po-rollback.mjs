import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {readSealedArenaPurchaseOrder} from '../server/readSealedArenaPurchaseOrder.mjs';
import {stageArenaMacroPurchaseOrder} from '../server/stageArenaMacroPurchaseOrder.mjs';
const share=process.argv[2];
if(!/^share_[0-9]+$/.test(share??'')||process.argv.length!==3)throw Error('USAGE: node scripts/test-arena-macro-po-rollback.mjs share_123');
if(!process.env.AJINE_COMMERCIAL_READONLY_DATABASE_URL||!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('ARENA_PO_DATABASE_URLS_REQUIRED');
const opts=connectionString=>({connectionString,connectionTimeoutMillis:5000,statement_timeout:60000});
const c=new pg.Client(opts(process.env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)),db=new pg.Client(opts(process.env.AJINE_CAMPAIGN_DATABASE_URL));
try{
 await c.connect();const source=await readSealedArenaPurchaseOrder(c,share);
 if(!source)throw Error('ARENA_SEALED_PO_NOT_READY');
 await db.connect();
 console.log(JSON.stringify(await stageArenaMacroPurchaseOrder(db,{source,secret:randomBytes(32).toString('hex'),apply:false})));
}finally{await c.end().catch(()=>{});await db.end().catch(()=>{});}
