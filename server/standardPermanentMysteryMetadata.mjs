import pg from 'pg';
import {resolveMacroProductForRoot,validateMacroProductSerial} from './macro/macroReplacementProduct.mjs';
export async function readStandardPermanentMystery(e,{env=process.env}={}){
 if(e?.verified!==true||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true)throw Error('VERIFIED_REGISTRATION_REQUIRED');
 const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 await db.connect();
 try{
 await db.query('BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const rows=(await db.query('SELECT * FROM public."Mystery_Card_Preview_Registry" WHERE registration_id=$1',[e.registrationId])).rows;
 if(!rows.length)return null;
 const r=rows[0];
 if(rows.length!==1||r.assembly_status!=='verified'||r.album_id!==e.albumId||r.copy_number!==e.copyNumber||!r.release_code||!r.character_code||!r.rarity_tier||typeof r.assignment_ref!=='string'||![r.artwork_pair_sha256,r.front_sha256,r.back_sha256].every(v=>/^[a-f0-9]{64}$/.test(v??'')))throw Error('PERMANENT_MYSTERY_NOT_VERIFIED');
 // Non-root serials must resolve to the confirmed root print and immutable artwork.
 if(!r.assignment_ref.startsWith('STREET-PHARAOHS-'+r.release_code+'-')){
  const event='macro-print:'+JSON.stringify(['standard-mystery',String(e.registrationId),r.album_id,r.copy_number]);
  const journal=(await db.query("SELECT card_serial_id,release_code,character_code,rarity_tier FROM ajine_private.collection1_inventory_journal WHERE event_key=$1 AND event_type='PRINT_CONFIRMED' AND account_code='INVENTORY_ASSET'",[event])).rows;
  if(journal.length!==1)throw Error('PERMANENT_MYSTERY_ROOT_PRINT_REQUIRED');
  const j=journal[0],{product,artwork}=await resolveMacroProductForRoot(db,{collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:j.release_code,characterCode:j.character_code,rarityTier:j.rarity_tier,cardSerialId:j.card_serial_id});
  if(product.cardSerialId!==r.assignment_ref||product.releaseCode!==r.release_code||product.characterCode!==r.character_code||product.rarityTier!==r.rarity_tier||artwork.pairSha256!==r.artwork_pair_sha256||artwork.frontSha256!==r.front_sha256||artwork.backSha256!==r.back_sha256)throw Error('PERMANENT_MYSTERY_REPLACEMENT_MISMATCH');
 }else validateMacroProductSerial({collectionCode:'STREET-PHARAOHS',releaseCode:r.release_code,serial:r.assignment_ref});
 return Object.freeze({schemaVersion:'ajine.permanent-mystery.v1',serial:r.assignment_ref,characterCode:r.character_code,releaseCode:r.release_code,rarity:r.rarity_tier,pairSha256:r.artwork_pair_sha256,frontSha256:r.front_sha256,backSha256:r.back_sha256,assigned:true,finalized:true});
 }finally{await db.end();}
}
