import pg from 'pg';
import {readVerifiedBetaRegistration} from '../server/pipeline1BetaNftRegistrationEvidence.mjs';
import {mapRegistrationToNftDirectus} from '../server/nftRegistrationStore.mjs';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_COPY34_REGISTRATION!=='YES')throw Error('CONFIRM_REQUIRED');
const e=await readVerifiedBetaRegistration({registrationId:'34'});
if(e.verified!==true||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||e.registrationId!=='34'||e.albumId!=='ALBUM-BETA-share_568240'||e.copyNumber!=='COPY-BETA-1')throw Error('REGISTRATION_EVIDENCE_MISMATCH');
const record={...mapRegistrationToNftDirectus({registration_id:e.registrationId,album_id:e.albumId,album_copy_number:e.copyNumber,registered_owner_id:e.registeredOwnerId,purchase_transaction_id:e.purchaseTransactionId,registration_date:e.registrationDate}),registration_status:'verified'};
if(!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('NFT_DB_REQUIRED');
const db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL});
await db.connect();
try{
 await db.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const snapshots=(await db.query('SELECT assignment_ref FROM ajine_private.test_mystery_artwork_snapshots WHERE registration_id=$1',['34'])).rows;
 if(snapshots.length!==1||snapshots[0].assignment_ref!=='TEST-ONLY-STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-008541196')throw Error('TEST_SNAPSHOT_REQUIRED');
 if(apply)await db.query('LOCK TABLE public."Abum_Registration" IN SHARE ROW EXCLUSIVE MODE');
 const read=async()=> (await db.query('SELECT * FROM public."Abum_Registration" WHERE registration_id=$1 OR (album_id=$2 AND album_copy_number=$3)',['34',e.albumId,e.copyNumber])).rows;
 const matches=r=>Object.entries(record).every(([k,v])=>k==='registration_date'?new Date(r[k]).toISOString()===v:r[k]===v);
 let rows=await read();
 if(rows.length>1||(rows.length===1&&!matches(rows[0])))throw Error('REGISTRATION_CONFLICT');
 if(apply&&!rows.length){
 const keys=Object.keys(record);
 await db.query('INSERT INTO public."Abum_Registration" ('+keys.join(',')+') VALUES ('+keys.map((_,i)=>'$'+(i+1)).join(',')+')',Object.values(record));
 rows=await read();
 }
 if(apply&&(rows.length!==1||!matches(rows[0])))throw Error('REGISTRATION_READBACK_FAILED');
 await db.query('COMMIT');
 console.log(JSON.stringify({verified:true,registrationId:'34',stored:rows.length===1,testOnly:true,mintAuthorized:false,inventoryChanged:false}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
