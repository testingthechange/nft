import pg from 'pg';
import {createHash} from 'node:crypto';
import {readCollection1ArtworkPair} from '../server/macro/collection1DirectusArtwork.mjs';
const serial='TEST-ONLY-STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-008541196';
const expected='4198af8364bc519714e812bc9a680633f77af86c20eb3f5ee74d37ed5df93c09';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_TEST_ARTWORK_STORAGE!=='YES')throw Error('CONFIRM_REQUIRED');
if(!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('NFT_DB_REQUIRED');
const db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL});
const sha=b=>createHash('sha256').update(b).digest('hex');
await db.connect();
try{
 await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const rows=(await db.query('SELECT assignment_ref,copy_number FROM ajine_private.standard_gathering_ping_receipts WHERE registration_id=$1',['34'])).rows;
 if(rows.length!==1||rows[0].assignment_ref!==serial||rows[0].copy_number!=='COPY-BETA-1')throw Error('TEST_ASSIGNMENT_MISMATCH');
 const {pair,frontBytes,backBytes}=await readCollection1ArtworkPair({characterCode:'AJINE-11',token:process.env.AJINE_DIRECTUS_ADMIN_TOKEN||process.env.AJINE_DIRECTUS_TOKEN,includeBytes:true});
 if(pair.pairSha256!==expected||sha(frontBytes)!==pair.frontSha256||sha(backBytes)!==pair.backSha256)throw Error('VERIFIED_ARTWORK_CHANGED');
 if(apply){
 await db.query("SELECT pg_advisory_xact_lock(183725,516)");
 await db.query(`CREATE TABLE IF NOT EXISTS ajine_private.test_mystery_artwork_snapshots (
 assignment_ref text PRIMARY KEY CHECK (assignment_ref LIKE 'TEST-ONLY-%'),
 registration_id text NOT NULL UNIQUE, character_code text NOT NULL,
 pair_sha256 text NOT NULL, pair_data jsonb NOT NULL,
 front_bytes bytea NOT NULL, back_bytes bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now())`);
 await db.query('INSERT INTO ajine_private.test_mystery_artwork_snapshots (assignment_ref,registration_id,character_code,pair_sha256,pair_data,front_bytes,back_bytes) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (assignment_ref) DO NOTHING',[serial,'34','AJINE-11',expected,JSON.stringify(pair),frontBytes,backBytes]);
 const saved=(await db.query('SELECT * FROM ajine_private.test_mystery_artwork_snapshots WHERE assignment_ref=$1',[serial])).rows[0];
 if(!saved||saved.registration_id!=='34'||saved.character_code!=='AJINE-11'||saved.pair_sha256!==expected||sha(saved.front_bytes)!==pair.frontSha256||sha(saved.back_bytes)!==pair.backSha256||Object.keys(pair).some(k=>saved.pair_data[k]!==pair[k]))throw Error('STORAGE_READBACK_MISMATCH');
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({verified:true,stored:apply,registrationId:'34',serial,pairSha256:expected,testOnly:true,inventoryChanged:false,mintAuthorized:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
