import pg from 'pg';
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
 if(rows.length!==1||r.assembly_status!=='verified'||r.album_id!==e.albumId||r.copy_number!==e.copyNumber||!r.release_code||!r.character_code||!r.rarity_tier||!r.assignment_ref?.startsWith('STREET-PHARAOHS-'+r.release_code+'-')||!/^[0-9]{9}$/.test(r.assignment_ref.slice(-9))||![r.artwork_pair_sha256,r.front_sha256,r.back_sha256].every(v=>/^[a-f0-9]{64}$/.test(v??'')))throw Error('PERMANENT_MYSTERY_NOT_VERIFIED');
 return Object.freeze({schemaVersion:'ajine.permanent-mystery.v1',serial:r.assignment_ref,characterCode:r.character_code,releaseCode:r.release_code,rarity:r.rarity_tier,pairSha256:r.artwork_pair_sha256,frontSha256:r.front_sha256,backSha256:r.back_sha256,assigned:true,finalized:true});
 }finally{await db.end();}
}
