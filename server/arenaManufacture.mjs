import pg from "pg";
import {randomUUID} from "node:crypto";
import {allocateArenaDrop} from "./arenaRandomAllocation.mjs";

// Internal persistence only. Caller must supply the authenticated, sealed paid ledger.
// No route, scheduler or automatic execution is installed here.
export async function manufactureArenaEdition(campaignId,sealedIntake){
 if(!Number.isSafeInteger(campaignId)||campaignId<1)throw Error("CAMPAIGN_ID_INVALID");
 const url=process.env.AJINE_CAMPAIGN_DATABASE_URL;
 if(!url)throw Error("CAMPAIGN_DB_REQUIRED");
 const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000});
 await db.connect();
 try{
 await db.query("BEGIN");
 const identity=await db.query("SELECT current_database() AS name");
 if(identity.rows[0].name!=="ajine_nft_postgres")throw Error("Wrong database");
 const {rows}=await db.query('SELECT *, release_at <= now() AS release_due FROM public."AJINE_Campaigns" WHERE id=$1 AND status=\'published\' FOR UPDATE',[campaignId]);
 if(rows.length!==1)throw Error("CAMPAIGN_NOT_FOUND");
 const c=rows[0];
 const existing=await db.query("SELECT count(*)::integer AS n, count(DISTINCT execution_id)::integer AS executions, count(*) FILTER (WHERE execution_id=$2)::integer AS matched FROM ajine_private.arena_manufactured_cards WHERE campaign_id=$1",[campaignId,c.drop_execution_id]);
 const e=existing.rows[0];
 if(c.drop_execution_status==="manufactured"){
 if(!c.drop_execution_id||c.edition_locked!==true||e.n!==c.final_edition_size||e.executions!==1||e.matched!==e.n||e.n<1)throw Error("MANUFACTURE_INCONSISTENT");
 await db.query("COMMIT");
 return {campaignId,executionId:c.drop_execution_id,editionSize:e.n,alreadyManufactured:true};
 }
 if(c.drop_execution_status||c.drop_execution_id||e.n!==0)throw Error("MANUFACTURE_STATE_CONFLICT");
 if(c.release_due!==true)throw Error("DROP_NOT_DUE");
 if(!c.artwork||typeof c.collection_name!=="string"||!c.collection_name.trim()||c.distribution_method!=="randomized")throw Error("CAMPAIGN_PRODUCT_INVALID");
 if(c.confirmed_paid_quantity!==c.final_edition_size||c.reserved_quantity!==0)throw Error("CAMPAIGN_COUNTS_NOT_FINAL");
 const result=allocateArenaDrop(c,sealedIntake);
 const executionId=randomUUID();
 for(const a of result.allocations){
 await db.query("INSERT INTO ajine_private.arena_manufactured_cards(product_id,campaign_id,collection_name,artwork_id,execution_id,edition_size,serial_number,purchase_slot,jingle_id,original_owner_id,order_id,paid_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",[randomUUID(),campaignId,c.collection_name,c.artwork,executionId,result.editionSize,a.serialNumber,a.slot,a.jingleId,a.ownerId,a.orderId,a.paidAt]);
 }
 const updated=await db.query('UPDATE public."AJINE_Campaigns" SET drop_execution_status=$2,drop_execution_id=$3,drop_verified_paid_quantity=$4,drop_locked_edition_size=$4,drop_executed_at=now(),drop_allocation_method=$5 WHERE id=$1',[campaignId,"manufactured",executionId,result.editionSize,result.method]);
 if(updated.rowCount!==1)throw Error("MANUFACTURE_BOARD_UPDATE");
 await db.query("COMMIT");
 return {campaignId,executionId,editionSize:result.editionSize,alreadyManufactured:false};
 }catch(e){await db.query("ROLLBACK");throw e;}finally{await db.end();}
}
