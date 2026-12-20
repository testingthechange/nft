import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const roomNumber='BETA-GIVEAWAY-002';
const quantity=10;
const rows=async(db,sql,params=[]) => (await db.query(sql,params)).rows;
const one=async(db,sql,params=[])=>{const result=await rows(db,sql,params);if(result.length!==1)throw Error('BETA_ROOM_EXPECTED_ONE_ROW');return result[0];};

export async function createBetaGiveawayDraft(db,{apply=false}={}){
 await db.query('BEGIN');
 try{
  if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  await db.query("SET LOCAL lock_timeout='5s'");
  // Fail rather than guessing which campaign or edition to use.
  const editions=await rows(db,`SELECT e.id,e.edition_number,e.edition_quantity,a.album_title,a.artist_name,a.album_id
   FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign
   WHERE lower(trim(a.album_title))='beta max' AND e.edition_number=1`);
  if(editions.length!==1)throw Error('BETA_MAX_EDITION_ONE_NOT_UNIQUE');
  const edition=editions[0];
  const current=await rows(db,'SELECT * FROM public."Arena_Rooms" WHERE room_number=$1 FOR UPDATE',[roomNumber]);
  if(current.length>1)throw Error('BETA_ROOM_NUMBER_CONFLICT');
  const validate=r=>r.state==='draft'&&r.album_edition===edition.id&&r.offer_quantity===quantity&&r.entry_capacity===quantity&&r.distribution_type==='giveaway'&&r.price_cents===0&&r.micro_selection==='common_sequential'&&r.macro_selection==='common'&&r.reservation_request==null&&r.reserved_pairs==null&&r.reservation_summary==null&&r.offer_lines==null;
  if(current.length&&!validate(current[0]))throw Error('EXISTING_BETA_ROOM_CONFLICT');
  let room=current[0],created=false;
  if(!room&&apply){
   room=await one(db,`INSERT INTO public."Arena_Rooms"(id,room_number,album_edition,offer_quantity,entry_capacity,distribution_type,price_cents,drop_at,claim_deadline,micro_selection,macro_selection,state)
    VALUES($1,$2,$3,$4,$4,'giveaway',0,clock_timestamp()+interval '24 hours',clock_timestamp()+interval '8 days','common_sequential','common','draft') RETURNING *`,[randomUUID(),roomNumber,edition.id,quantity]);
   if(!validate(room))throw Error('BETA_ROOM_READBACK_FAILED');
   created=true;
  }
  await db.query(apply?'COMMIT':'ROLLBACK');
  return {validated:true,applied:apply,created,replayed:!!current.length,roomId:room?.id??null,roomNumber,albumTitle:edition.album_title,artist:edition.artist_name,albumId:edition.album_id,editionId:edition.id,editionNumber:edition.edition_number,entryCapacity:quantity,offerQuantity:quantity,distributionType:'giveaway',priceCents:0,microSelection:'common_sequential',macroSelection:'common',state:'draft',dropAt:room?.drop_at??null,claimDeadline:room?.claim_deadline??null,inventoryChanged:false,roomOpened:false,mintAuthorized:false,globalMintSettingChanged:false};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const apply=process.argv.includes('--apply');
 if(process.argv.slice(2).some(x=>x!=='--apply')||(apply&&process.env.AJINE_CONFIRM_BETA_GIVEAWAY_ROOM!=='YES'))throw Error('BETA_ROOM_EXPLICIT_CONFIRMATION_REQUIRED');
 const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.AJINE_NFT_DATABASE_URL;
 if(!connectionString)throw Error('NFT_DATABASE_URL_REQUIRED');
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:20000});
 await db.connect();
 try{console.log(JSON.stringify(await createBetaGiveawayDraft(db,{apply})));}finally{await db.end();}
}
