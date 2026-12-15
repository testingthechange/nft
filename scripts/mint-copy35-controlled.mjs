import pg from 'pg';
import {checkStandardTestMintPackage} from '../server/standardTestMintPackageGate.mjs';
import {executeStandardMint} from '../server/albumStandardMintExecution.mjs';
const env=process.env;
if(env.AJINE_CONFIRM_COPY35_MINT!=='YES'||process.argv.length!==2)throw Error('EXPLICIT_COPY35_CONFIRMATION_REQUIRED');
const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL});
await db.connect();
try{
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const p=await checkStandardTestMintPackage(db);
 const response=await fetch('https://ajine-nft-api.onrender.com/beta/block-radius-copy/35.json',{redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('LIVE_METADATA_UNAVAILABLE');
 const m=await response.json(),t=m.testPackage;
 if(m.registrationId!==p.registrationId||m.albumId!==p.albumId||m.copyNumber!==p.copyNumber||t?.schemaVersion!=='ajine.standard-test-package.v1'||t.testOnly!==true||t.serial!==p.serial||Object.keys(p.artwork).some(k=>t.artwork?.[k]!==p.artwork[k].sha256))throw Error('LIVE_METADATA_PACKAGE_MISMATCH');
 // These switches exist only inside this one-shot CLI process, never in Render.
 const keys=['AJINE_AMOY_MINT_ENABLED','AJINE_BETA_MINT_ENDPOINT_ENABLED','AJINE_ALBUM_STANDARD_MINT_ENABLED','AJINE_BETA_MINT_DELIVERY_READY'];
 const old=Object.fromEntries(keys.map(k=>[k,env[k]]));
 try{
  for(const k of keys)env[k]='true';
  const result=await executeStandardMint(db,{registrationId:'35',env});
  console.log(JSON.stringify(result));
  if(result.status!=='stored')process.exitCode=1;
 }finally{for(const k of keys){if(old[k]===undefined)delete env[k];else env[k]=old[k];}}
}finally{await db.end();}
