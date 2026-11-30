import pg from "pg";
import {randomUUID} from "node:crypto";
import {previewSandboxAllocation} from "../server/arenaSandboxAllocation.mjs";
const id=Number(process.argv.find(a=>a.startsWith("--campaign="))?.split("=")[1]);
if(!Number.isSafeInteger(id)||id<1||!process.argv.includes("--sandbox"))throw Error("Explicit --sandbox --campaign=ID required");
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.NFT_DATABASE_URL;
if(!url)throw Error("NFT database URL required");
const db=new pg.Client({connectionString:url});
await db.connect();
try{
 await db.query("BEGIN");
 if((await db.query("SELECT current_database() AS name")).rows[0].name!=="ajine_nft_postgres")throw Error("Wrong database");
 // Fetch before locking the NFT campaign row to avoid cross-service lock inversion.
 const {rows}=await db.query('SELECT * FROM public."AJINE_Campaigns" WHERE id=$1 AND status=\'published\'',[id]);
 if(rows.length!==1)throw Error("CAMPAIGN_NOT_FOUND");
 const c=rows[0];
 if(c.edition_locked)throw Error("SANDBOX_EDITION_LOCKED");
 if(c.drop_execution_id)throw Error("SANDBOX_PRODUCTION_EXECUTION_EXISTS");
 if(!c.artwork||!c.collection_name)throw Error("SANDBOX_PRODUCT_MISSING");
 if(!Number.isFinite(Date.parse(c.release_at)))throw Error("SANDBOX_RELEASE_TIME_INVALID");
 if(Date.parse(c.release_at)>Date.now())throw Error("SANDBOX_RELEASE_NOT_DUE: "+new Date(c.release_at).toISOString());
 const result=await previewSandboxAllocation(c);
 const locked=(await db.query('SELECT * FROM public."AJINE_Campaigns" WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(!locked||locked.status!=="published"||locked.edition_locked||locked.drop_execution_id||locked.current_pool_size!==c.current_pool_size||String(locked.release_at)!==String(c.release_at)||locked.artwork!==c.artwork||locked.collection_name!==c.collection_name||locked.confirmed_paid_quantity!==result.paid||locked.reserved_quantity!==0)throw Error("CAMPAIGN_CHANGED");
 await db.query(`
 CREATE TABLE IF NOT EXISTS ajine_private.arena_sandbox_manufactured_cards (
 product_id uuid PRIMARY KEY, campaign_id integer NOT NULL, execution_id uuid NOT NULL,
 collection_name text NOT NULL, artwork_id uuid NOT NULL, edition_size integer NOT NULL,
 serial_number integer NOT NULL CHECK(serial_number BETWEEN 1 AND edition_size),
 purchase_slot integer NOT NULL, jingle_id text NOT NULL, original_owner_id text NOT NULL,
 order_id uuid NOT NULL, manufactured_at timestamptz NOT NULL DEFAULT now(),
 archived_at timestamptz
 );
 CREATE UNIQUE INDEX IF NOT EXISTS arena_sandbox_active_serial ON ajine_private.arena_sandbox_manufactured_cards(campaign_id,serial_number) WHERE archived_at IS NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS arena_sandbox_active_slot ON ajine_private.arena_sandbox_manufactured_cards(campaign_id,purchase_slot) WHERE archived_at IS NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS arena_sandbox_active_jingle ON ajine_private.arena_sandbox_manufactured_cards(jingle_id) WHERE archived_at IS NULL;
 REVOKE ALL ON ajine_private.arena_sandbox_manufactured_cards FROM PUBLIC;
 `);
 const existing=await db.query("SELECT count(*)::int AS n FROM ajine_private.arena_sandbox_manufactured_cards WHERE campaign_id=$1 AND archived_at IS NULL",[id]);
 if(existing.rows[0].n)throw Error("SANDBOX_ALREADY_MANUFACTURED");
 const executionId=randomUUID();
 for(const a of result.allocations)await db.query("INSERT INTO ajine_private.arena_sandbox_manufactured_cards(product_id,campaign_id,execution_id,collection_name,artwork_id,edition_size,serial_number,purchase_slot,jingle_id,original_owner_id,order_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",[randomUUID(),id,executionId,c.collection_name,c.artwork,result.editionSize,a.serialNumber,a.slot,a.jingleId,a.ownerId,a.orderId]);
 const apply=process.argv.includes("--apply");
 await db.query(apply?"COMMIT":"ROLLBACK");
 console.log(JSON.stringify({sandbox:true,committed:apply,campaignId:id,paid:result.paid,editionSize:result.editionSize,executionId}));
}catch(e){await db.query("ROLLBACK");throw e;}finally{await db.end();}
