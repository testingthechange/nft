import pg from 'pg';
import {reconcileMicroEdition,reconciliationSql} from '../server/microEditionReconciliation.mjs';
const editionId=Number(process.argv[2]),previewQuantity=Number(process.argv[3]??200);
if(process.argv.length>4||!Number.isSafeInteger(editionId)||editionId<1||!Number.isSafeInteger(previewQuantity)||previewQuantity<1)throw Error('USAGE: node scripts/reconcile-micro-edition.mjs EDITION_ID [PREVIEW_QUANTITY]');
const connectionString=process.env.AJINE_NFT_DATABASE_URL||process.env.DATABASE_URL;
if(!connectionString)throw Error('NFT_DATABASE_URL_REQUIRED');
const client=new pg.Client({connectionString});
await client.connect();
try{
 await client.query('BEGIN TRANSACTION READ ONLY');
 const result=await client.query(reconciliationSql,[editionId]);
 if(result.rows.length!==1)throw Error('MICRO_RECONCILE_EDITION_INVENTORY_NOT_UNIQUE');
 console.log(JSON.stringify(reconcileMicroEdition({...result.rows[0],previewQuantity})));
}finally{
 try{await client.query('ROLLBACK');}finally{await client.end();}
}
