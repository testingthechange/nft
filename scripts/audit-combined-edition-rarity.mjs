import pg from 'pg';
import {readEditionRarityAudit} from '../server/combinedEditionRarityAudit.mjs';
if(process.argv.length>3||process.argv.includes('--apply'))throw Error('READ_ONLY: node scripts/audit-combined-edition-rarity.mjs EDITION_ID');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.AJINE_NFT_DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:30000});
await db.connect();
try{console.log(JSON.stringify(await readEditionRarityAudit(db,Number(process.argv[2]??2))));}
finally{await db.end();}
