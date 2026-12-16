import pg from 'pg';
import {isDeepStrictEqual} from 'node:util';
import {readExistingSandboxMockState} from '../server/macro/mockExistingSandboxPull.mjs';
import {runSandboxMockArtworkAssembly} from '../server/macro/mockSandboxArtworkAssembly.mjs';
if(process.argv.length!==2)throw Error('NO_ARGUMENTS_READ_ONLY_MOCK');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
const token=process.env.AJINE_DIRECTUS_TOKEN||process.env.DIRECTUS_TOKEN;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
try{
 await db.connect();
 await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const before=await readExistingSandboxMockState(db);
 const result=await runSandboxMockArtworkAssembly(before,{token});
 if(!isDeepStrictEqual(before,await readExistingSandboxMockState(db)))throw Error('MOCK_STATE_CHANGED');
 await db.query('ROLLBACK');
 console.log(JSON.stringify({...result,readOnlyTransaction:true,sourceReadbackUnchanged:true}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
