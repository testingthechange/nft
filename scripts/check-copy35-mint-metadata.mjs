import pg from 'pg';
import {checkStandardTestMintPackage} from '../server/standardTestMintPackageGate.mjs';
const db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL});
await db.connect();
try{
 const p=await checkStandardTestMintPackage(db);
 const response=await fetch('https://ajine-nft-api.onrender.com/beta/block-radius-copy/35.json',{redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('LIVE_METADATA_UNAVAILABLE');
 const m=await response.json(),t=m.testPackage;
 if(m.registrationId!==p.registrationId||m.albumId!==p.albumId||m.copyNumber!==p.copyNumber||t?.schemaVersion!=='ajine.standard-test-package.v1'||t.testOnly!==true||t.serial!==p.serial||Object.keys(p.artwork).some(k=>t.artwork?.[k]!==p.artwork[k].sha256))throw Error('LIVE_METADATA_PACKAGE_MISMATCH');
 console.log(JSON.stringify({...p,liveMetadataVerified:true}));
}finally{await db.end();}
