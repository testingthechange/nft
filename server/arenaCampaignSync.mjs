import pg from "pg";
import {advanceCampaign} from "./campaignPoolPolicy.mjs";
export async function syncCampaign(input){
 const {campaignId,paid,reserved,highestCommittedSlot}=input;
 if([campaignId,paid,reserved,highestCommittedSlot].some(n=>!Number.isSafeInteger(n)||n<0)||campaignId<1)throw Error("COUNTS_INVALID");
 const daily=[input.paidLast24h,input.paidPrevious24h];
 const hasDaily=daily.every(n=>n===null||Number.isSafeInteger(n)&&n>=0&&n<=paid);
 if(daily.some(n=>n!==undefined)&&(!hasDaily||(daily.every(Number.isSafeInteger)&&daily[0]+daily[1]>paid)))throw Error("DAILY_COUNTS_INVALID");
 const url=process.env.AJINE_CAMPAIGN_DATABASE_URL;
 if(!url)throw Error("CAMPAIGN_DB_REQUIRED");
 const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000});
 await db.connect();
 try{
 await db.query("BEGIN");
 const {rows}=await db.query('SELECT * FROM public."AJINE_Campaigns" WHERE id=$1 AND status=\'published\' FOR UPDATE',[campaignId]);
 if(rows.length!==1)throw Error("CAMPAIGN_NOT_FOUND");
 const c=rows[0];
 if(c.confirmed_paid_quantity!=null&&paid<c.confirmed_paid_quantity)throw Error("STALE_PAID_COUNTS");
 const next=c.edition_locked?c:advanceCampaign(c,{paid,reserved,highestCommittedSlot,expand:true});
 if(c.edition_locked&&(paid!==c.final_edition_size||reserved!==0))throw Error("LOCKED_COUNTS");
 await db.query('UPDATE public."AJINE_Campaigns" SET current_pool_size=$2,edition_locked=$3,final_edition_size=$4,confirmed_paid_quantity=$5,reserved_quantity=$6,demand_metrics_at=now() WHERE id=$1',[campaignId,next.current_pool_size,next.edition_locked,next.final_edition_size,paid,reserved]);
 if(hasDaily)await db.query('UPDATE public."AJINE_Campaigns" SET paid_last_24h=$2,paid_previous_24h=$3 WHERE id=$1',[campaignId,...daily]);
 await db.query("COMMIT");
 return {id:campaignId,current_pool_size:next.current_pool_size,edition_locked:next.edition_locked,final_edition_size:next.final_edition_size};
 }catch(e){await db.query("ROLLBACK");throw e;}finally{await db.end();}
}
