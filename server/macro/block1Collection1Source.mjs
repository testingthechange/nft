import pg from 'pg';

/**
 * Read-only Macro source adapter for Block 1 / Collection 1.
 * It exposes the verified 13 release ranges only. It does not reserve,
 * consume, print, or connect to any other collection or subsystem.
 */
export function createBlock1Collection1Source({
 connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,
 clientFactory=options=>new pg.Client(options)
}={}){
 return async function readCollection1Ranges(){
  if(!connectionString)throw Error('COLLECTION1_SOURCE_DB_REQUIRED');
  const db=clientFactory({
   connectionString,connectionTimeoutMillis:7000,statement_timeout:15000,
   ssl:process.env.PGSSLMODE==='require'?{rejectUnauthorized:false}:undefined
  });
  await db.connect();
  try{
   await db.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const identity=(await db.query('SELECT current_database() AS name')).rows[0];
   if(identity?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
   const {rows}=await db.query(`
    SELECT r.release_code,r.rarity_tier,r.lifetime_max_supply,
      r.collection_serial_prefix,r.collection_serial_first,
      r.collection_serial_last,r.collection_serial_count,
      ch.character_code,c.collection_code,c.distribution_enabled
    FROM public."AJINE_Master_Releases" r
    JOIN public."AJINE_Characters" ch ON ch.id=r.character
    JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
    WHERE c.collection_code=$1
    ORDER BY r.release_code
   `,['STREET-PHARAOHS']);
   if(rows.length!==13)throw Error('COLLECTION1_RELEASE_SET_INVALID');
   let total=0;
   const releases=rows.map(row=>{
    if(row.collection_code!=='STREET-PHARAOHS')throw Error('MACRO_COLLECTION1_ONLY');
    if(row.distribution_enabled===true)throw Error('COLLECTION1_DISTRIBUTION_MUST_REMAIN_DISABLED');
    if(!row.collection_serial_prefix||!row.collection_serial_first||!row.collection_serial_last||
      Number(row.collection_serial_count)!==Number(row.lifetime_max_supply))
      throw Error('COLLECTION1_SERIAL_RANGES_NOT_READY');
    total+=Number(row.collection_serial_count);
    return {
     releaseCode:row.release_code,characterCode:row.character_code,
     rarityTier:row.rarity_tier,serialPrefix:row.collection_serial_prefix,
     firstSequence:1,lastSequence:Number(row.collection_serial_count),
     totalCount:Number(row.collection_serial_count),
     availableCount:Number(row.collection_serial_count)
    };
   });
   if(total!==40_000_000)throw Error('COLLECTION1_TOTAL_MISMATCH');
   await db.query('COMMIT');
   return Object.freeze({
    collectionCode:'STREET-PHARAOHS',
    snapshotId:'collection1-readonly:'+rows.map(x=>x.release_code).join('|'),
    verified:true,distributionEnabled:false,totalUnits:total,
    releases:Object.freeze(releases),
    selectionOnly:true,printAuthorized:false,inventoryChanged:false
   });
  }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
  finally{await db.end().catch(()=>{});}
 };
}
