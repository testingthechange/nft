import pg from 'pg';
export function createMacroAwardOutcomeReader({connectionString=process.env.AJINE_MACRO_AWARD_READ_DATABASE_URL,clientFactory=o=>new pg.Client(o)}={}){
 return async function readOutcome({registrationId,source}){
  if(!connectionString)throw Error('MACRO_AWARD_READ_DB_REQUIRED');
  const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
  await db.connect();
  try{
   await db.query('BEGIN READ ONLY');
   const name=await db.query('SELECT current_database() AS name');
   if(name.rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
   const {rows}=await db.query(`SELECT d.decision_id AS "decisionId",d.registration_id AS "registrationId",d.generator_source AS source,d.won,d.rarity_tier AS "rarityTier",o.won AS "originalWon"
   FROM ajine_private.macro_award_decisions d
   JOIN public."Abum_Registration" r ON r.registration_id=d.registration_id AND r.album_id=d.album_id AND r.album_copy_number=d.copy_number AND r.registration_status='verified'
   LEFT JOIN ajine_private.macro_award_decisions o ON o.decision_id=d.original_decision_id AND o.registration_id=d.registration_id AND o.album_id=d.album_id AND o.copy_number=d.copy_number AND o.generator_source='original_mystery'
   WHERE d.registration_id=$1 AND d.generator_source=$2`,[registrationId,source]);
   if(rows.length!==1)throw Error('AUTHORITATIVE_AWARD_NOT_FOUND');
   return Object.freeze({...rows[0],verifiedRegistration:true,finalized:true,simulation:false});
  }finally{await db.query('ROLLBACK').catch(()=>{});await db.end();}
 };
}
