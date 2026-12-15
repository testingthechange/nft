import pg from 'pg';
import {createHash} from 'node:crypto';
import {verifyTestFourArtworkPackage} from '../server/testFourArtworkPackage.mjs';
import {readVerifiedBlockRadiusManifest} from '../server/nftBetaMetadataEndpoint.mjs';
const identity={registrationId:'34',albumId:'ALBUM-BETA-share_568240',copyNumber:'COPY-BETA-1'};
const serial='TEST-ONLY-STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-008541196';
const expected='4198af8364bc519714e812bc9a680633f77af86c20eb3f5ee74d37ed5df93c09';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_COPY34_ASSEMBLY!=='YES')throw Error('CONFIRM_REQUIRED');
if(!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('NFT_DB_REQUIRED');
const sha=b=>createHash('sha256').update(b).digest('hex');
const db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL});
await db.connect();
try{
 await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const reg=(await db.query('SELECT album_id,album_copy_number,registration_status FROM public."Abum_Registration" WHERE registration_id=$1',['34'])).rows;
 if(reg.length!==1||reg[0].album_id!==identity.albumId||reg[0].album_copy_number!==identity.copyNumber||reg[0].registration_status!=='verified')throw Error('REGISTRATION_MISMATCH');
 const s=(await db.query('SELECT * FROM ajine_private.test_mystery_artwork_snapshots WHERE registration_id=$1',['34'])).rows;
 if(s.length!==1||s[0].assignment_ref!==serial||s[0].character_code!=='AJINE-11'||s[0].pair_sha256!==expected)throw Error('SNAPSHOT_MISMATCH');
 const a=s[0],p=a.pair_data;
 if(p.pairSha256!==expected||p.characterCode!=='AJINE-11'||p.collectionCode!=='STREET-PHARAOHS'||sha(a.front_bytes)!==p.frontSha256||sha(a.back_bytes)!==p.backSha256)throw Error('ARTWORK_MISMATCH');
 const backs=(await db.query('SELECT * FROM public."Album_Back_Registry" WHERE registration_id=$1',['34'])).rows;
 const b=backs[0];
 if(backs.length!==1||b.album_id!==identity.albumId||b.copy_number!==identity.copyNumber||b.status!=='registered'||b.manifest_id!=='pub_a8af3d4fb341')throw Error('ALBUM_BACK_MISMATCH');
 const cover=await readVerifiedBlockRadiusManifest({env:process.env,shareId:'share_568240'});
 const image=await fetch(cover.coverUrl,{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!image.ok||!image.headers.get('content-type')?.startsWith('image/'))throw Error('ALBUM_FRONT_UNAVAILABLE');
 const front=Buffer.from(await image.arrayBuffer());
 if(!front.length||front.length>20000000)throw Error('ALBUM_FRONT_SIZE');
 const result=verifyTestFourArtworkPackage({identity,album:{...identity,front:{bytes:front,sha256:sha(front)},back:{bytes:Buffer.from(b.back_artwork),sha256:b.artwork_sha256}},mystery:{...identity,testOnly:true,serial,front:{bytes:a.front_bytes,sha256:p.frontSha256},back:{bytes:a.back_bytes,sha256:p.backSha256}}});
 const record={registration_id:'34',album_id:identity.albumId,copy_number:identity.copyNumber,character_code:'AJINE-11',assignment_ref:serial,release_code:'GLOBAL-MACRO-I-SLOT-12',rarity_tier:'Common',artwork_pair_sha256:expected,front_sha256:p.frontSha256,back_sha256:p.backSha256,assembly_status:'test_verified',status:'test_preview',front_image:'d285d462-e386-4c3e-a5b5-e8f7426f4a71',back_image:'31eacc73-7c8e-41fd-b243-8c05b865ae2b'};
 if(apply){
 await db.query("SELECT pg_advisory_xact_lock(hashtext($1))",['assembly:34']);
 const read=async()=> (await db.query('SELECT *,front_image::text AS front_image,back_image::text AS back_image FROM public."Mystery_Card_Preview_Registry" WHERE registration_id=$1',['34'])).rows;
 let rows=await read();
 const keys=Object.keys(record);
 if(!rows.length){
 await db.query('INSERT INTO public."Mystery_Card_Preview_Registry" (id,'+keys.join(',')+') VALUES (gen_random_uuid(),'+keys.map((_,i)=>'$'+(i+1)).join(',')+')',Object.values(record));
 rows=await read();
 }
 if(rows.length!==1||!keys.every(k=>rows[0][k]===record[k]))throw Error('REGISTRY_READBACK_CONFLICT');
 }
 await db.query('COMMIT');
 console.log(JSON.stringify({...result,registryVerified:apply,deliveryAuthorized:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
