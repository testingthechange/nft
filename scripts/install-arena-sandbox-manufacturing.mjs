import pg from "pg";
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.NFT_DATABASE_URL;
if(!url)throw Error("NFT database URL required");
const db=new pg.Client({connectionString:url});
await db.connect();
try{
 await db.query("BEGIN");
 if((await db.query("SELECT current_database() AS name")).rows[0]?.name!=="ajine_nft_postgres")throw Error("Wrong database");
 await db.query(`
 CREATE TABLE IF NOT EXISTS ajine_private.arena_sandbox_manufactured_cards (
 product_id uuid PRIMARY KEY,
 campaign_id integer NOT NULL REFERENCES public."AJINE_Campaigns"(id) ON DELETE RESTRICT,
 execution_id uuid NOT NULL,
 collection_name text NOT NULL,
 artwork_id uuid NOT NULL,
 edition_size integer NOT NULL CHECK(edition_size>0),
 serial_number integer NOT NULL CHECK(serial_number BETWEEN 1 AND edition_size),
 purchase_slot integer NOT NULL CHECK(purchase_slot>0 AND purchase_slot<=edition_size),
 jingle_id text NOT NULL,
 original_owner_id text NOT NULL,
 order_id uuid NOT NULL,
 manufactured_at timestamptz NOT NULL DEFAULT now(),
 archived_at timestamptz
 );
 CREATE UNIQUE INDEX IF NOT EXISTS arena_sandbox_active_serial ON ajine_private.arena_sandbox_manufactured_cards(campaign_id,serial_number) WHERE archived_at IS NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS arena_sandbox_active_slot ON ajine_private.arena_sandbox_manufactured_cards(campaign_id,purchase_slot) WHERE archived_at IS NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS arena_sandbox_active_jingle ON ajine_private.arena_sandbox_manufactured_cards(jingle_id) WHERE archived_at IS NULL;
 REVOKE ALL ON ajine_private.arena_sandbox_manufactured_cards FROM PUBLIC;
 `);
 const apply=process.argv.includes("--apply");
 await db.query(apply?"COMMIT":"ROLLBACK");
 console.log(apply?"Arena sandbox manufacturing table installed. No cards created.":"Arena sandbox manufacturing table preview passed. No changes committed.");
}catch(e){await db.query("ROLLBACK");throw e;}finally{await db.end();}
