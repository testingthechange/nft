// Install the isolated Arena finalized Micro/Macro outcomes registry.
// Dry-run by default. No outcome rows, card assignments or live drop changes.
import pg from 'pg';
import {readFile} from 'node:fs/promises';

const apply=process.argv.includes('--apply');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL ?? process.env.NFT_DATABASE_URL;
if(!url || !/^postgres(?:ql)?:\/\//.test(url))throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:30000});
const name='ajine_private.arena_finalized_rarity_outcomes';
async function inspect(){
 const result=await db.query('SELECT to_regclass($1) IS NOT NULL AS exists',[name]);
 return result.rows[0].exists;
}
try {
 await db.connect();
 const database=(await db.query('SELECT current_database() AS database')).rows[0].database;
 if(database!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 const existed=await inspect();
 console.log(JSON.stringify({database,collection:name,apply,alreadyInstalled:existed,secondChanceEnabled:false}));
 if(apply && !existed){
   if(process.env.AJINE_CONFIRM_ARENA_RARITY_REGISTRY_INSTALL!=='YES')
     throw Error('AJINE_CONFIRM_ARENA_RARITY_REGISTRY_INSTALL=YES_REQUIRED');
   const sql=await readFile(new URL('../server/migrations/arena_finalized_rarity_outcomes.sql',import.meta.url),'utf8');
   await db.query(sql);
 }
 if(apply){
  if(!(await inspect()))throw Error('ARENA_OUTCOME_REGISTRY_VERIFY_FAILED');
  const r=await db.query('SELECT count(*)::integer AS n FROM '+name);
  console.log(JSON.stringify({status:'PASS',schemaVerified:true,outcomeRows:r.rows[0].n,liveDistributionChanged:false}));
 }else console.log(existed?'PASS: REGISTRY_PRESENT':'DRY_RUN_ONLY: NO_CHANGES');
}catch(e){
 console.error('ARENA_OUTCOME_REGISTRY_INSTALL_FAILED:',String(e.message).replace(/postgres(?:ql)?:\/\/[^\s]+/g,'[REDACTED]'));
 process.exitCode=1;
}finally{await db.end().catch(()=>{});}
