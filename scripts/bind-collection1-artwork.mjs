import pg from 'pg';
import {createBlock1Collection1Source} from '../server/macro/block1Collection1Source.mjs';
import {readCollection1ArtworkPair} from '../server/macro/collection1DirectusArtwork.mjs';
import {storeCollection1Artwork,readCollection1SerialArtwork} from '../server/macro/collection1ArtworkStorage.mjs';

const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_COLLECTION1_ARTWORK!=='YES')throw Error('ARTWORK_APPLY_CONFIRMATION_REQUIRED');
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!connectionString)throw Error('NFT_DATABASE_REQUIRED');
const snapshot=await createBlock1Collection1Source({connectionString})();
const prepared=[],missing=[];
for(const release of snapshot.releases){
 try{
  const artwork=await readCollection1ArtworkPair({characterCode:release.characterCode,includeBytes:true});
  prepared.push({release,...artwork,firstSequence:release.firstSequence,lastSequence:release.lastSequence});
 }catch(error){
  if(error.message!=='COLLECTION1_ARTWORK_FILE_REQUIRED')throw error;
  missing.push({releaseCode:release.releaseCode,characterCode:release.characterCode,reason:'FRONT_OR_CUSTOM_BACK_FILE_MISSING'});
 }
}
if(missing.length){
 console.log(JSON.stringify({apply:false,verifiedPairs:prepared.length,missingCount:missing.length,missing,allReady:false,inventoryChanged:false,serialBindingsChanged:false},null,2));
 if(apply)throw Error('ARTWORK_BIND_BLOCKED_MISSING_FILES');
 process.exit(0);
}
const db=new pg.Client({connectionString,ssl:process.env.PGSSLMODE==='require'?{rejectUnauthorized:false}:undefined});
await db.connect();
try{
 await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 if(apply){
  await db.query('SELECT pg_advisory_xact_lock(183725,504)');
  for(const item of prepared){
   await storeCollection1Artwork(db,item);
   for(const sequence of new Set([item.firstSequence,item.lastSequence])){
    const result=await readCollection1SerialArtwork(db,{releaseCode:item.release.releaseCode,sequence});
    if(result.pairSha256!==item.pair.pairSha256)throw Error('ARTWORK_READBACK_MISMATCH');
   }
  }
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({apply,verifiedPairs:prepared.length,boundUnits:apply?snapshot.totalUnits:0,readbackVerified:apply,inventoryChanged:false,distributionActive:false}));
}catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
finally{await db.end();}
