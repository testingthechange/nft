import pg from "pg";
// Server-only owner-scoped card projection; never expose a public arbitrary-owner route.
export async function readArenaOwnedCards(ownerId){
 if(typeof ownerId!=="string"||ownerId.length<4||ownerId.length>256)throw Error("OWNER_INVALID");
 const url=process.env.AJINE_CAMPAIGN_DATABASE_URL;
 if(!url)throw Error("CAMPAIGN_DB_REQUIRED");
 const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:7000});
 await db.connect();
 try{
  const id=(await db.query("SELECT current_database() AS name")).rows[0]?.name;
  if(id!=="ajine_nft_postgres")throw Error("WRONG_DATABASE");
  const {rows}=await db.query(`
    SELECT m.product_id,m.campaign_id,m.collection_name,m.artwork_id,
           m.edition_size,m.serial_number,m.jingle_id,m.manufactured_at,
           c.campaign_name,c.drop_execution_id
    FROM ajine_private.arena_sandbox_manufactured_cards m
    JOIN public."AJINE_Campaigns" c ON c.id=m.campaign_id
    WHERE m.original_owner_id=$1 AND m.archived_at IS NULL
      AND c.drop_execution_status='sandbox_manufactured'
      AND c.drop_execution_id=m.execution_id
    ORDER BY m.manufactured_at DESC,m.serial_number LIMIT 100`,[ownerId]);
  return rows.map(c=>({productId:c.product_id,campaignId:c.campaign_id,
   campaignName:c.campaign_name,collectionName:c.collection_name,artworkId:c.artwork_id,
   editionSize:c.edition_size,serialNumber:c.serial_number,jingleId:c.jingle_id,
   manufacturedAt:c.manufactured_at,sandbox:true}));
 }finally{await db.end();}
}