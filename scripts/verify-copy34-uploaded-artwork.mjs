import pg from 'pg';
import {readCollection1ArtworkPair} from '../server/macro/collection1DirectusArtwork.mjs';
const serial='TEST-ONLY-STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-008541196';
const db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL});
if(!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('NFT_DB_REQUIRED');
await db.connect();
try{
 await db.query('BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const rows=(await db.query('SELECT assignment_ref,copy_number FROM ajine_private.standard_gathering_ping_receipts WHERE registration_id=$1',['34'])).rows;
 if(rows.length!==1||rows[0].assignment_ref!==serial||rows[0].copy_number!=='COPY-BETA-1')throw Error('EXISTING_TEST_ASSIGNMENT_MISMATCH');
 const {pair,frontBytes,backBytes}=await readCollection1ArtworkPair({characterCode:'AJINE-11',token:process.env.AJINE_DIRECTUS_ADMIN_TOKEN||process.env.AJINE_DIRECTUS_TOKEN,includeBytes:true});
 if(pair.frontArtwork!=='directus-file:d285d462-e386-4c3e-a5b5-e8f7426f4a71'||pair.backArtwork!=='directus-file:31eacc73-7c8e-41fd-b243-8c05b865ae2b')throw Error('UPLOADED_FILES_MISMATCH');
 console.log(JSON.stringify({verified:true,registrationId:'34',serial,characterCode:'AJINE-11',frontBytes:frontBytes.length,backBytes:backBytes.length,pairSha256:pair.pairSha256,frontSha256:pair.frontSha256,backSha256:pair.backSha256,testOnly:true,stored:false,inventoryChanged:false}));
}finally{await db.query('ROLLBACK').catch(()=>{});await db.end();}
