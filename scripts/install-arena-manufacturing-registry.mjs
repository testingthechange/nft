import pg from "pg";
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.NFT_DATABASE_URL;
if(!url)throw Error("NFT database URL required");
const db=new pg.Client({connectionString:url});
await db.connect();
try{
 await db.query("BEGIN");
 const {rows}=await db.query("SELECT current_database() AS name");
 if(rows[0].name!=="ajine_nft_postgres")throw Error("Wrong database");
 await db.query(`
 CREATE SCHEMA IF NOT EXISTS ajine_private;
 CREATE TABLE IF NOT EXISTS ajine_private.arena_manufactured_cards (
 product_id uuid PRIMARY KEY,
 campaign_id integer NOT NULL REFERENCES public."AJINE_Campaigns"(id) ON DELETE RESTRICT,
 collection_name text NOT NULL CHECK(length(collection_name)>0),
 artwork_id uuid NOT NULL,
 execution_id uuid NOT NULL,
 edition_size integer NOT NULL CHECK(edition_size>0),
 serial_number integer NOT NULL CHECK(serial_number>0 AND serial_number<=edition_size),
 purchase_slot integer NOT NULL CHECK(purchase_slot>0 AND purchase_slot<=edition_size),
 jingle_id text NOT NULL UNIQUE CHECK(jingle_id ~ '^AJINE-JINGLE-[A-F0-9]{64}$'),
 original_owner_id text NOT NULL CHECK(length(original_owner_id)>0),
 order_id uuid NOT NULL,
 paid_at timestamptz NOT NULL,
 manufactured_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(campaign_id,serial_number),
 UNIQUE(campaign_id,purchase_slot)
 );
 REVOKE ALL ON ajine_private.arena_manufactured_cards FROM PUBLIC;
 CREATE OR REPLACE FUNCTION ajine_private.guard_arena_manufactured_card() RETURNS trigger LANGUAGE plpgsql AS $guard$
 BEGIN
 RAISE EXCEPTION 'Manufactured card identity is immutable';
 END;
 $guard$;
 DROP TRIGGER IF EXISTS arena_manufactured_card_immutable ON ajine_private.arena_manufactured_cards;
 CREATE TRIGGER arena_manufactured_card_immutable BEFORE UPDATE OR DELETE ON ajine_private.arena_manufactured_cards FOR EACH ROW EXECUTE FUNCTION ajine_private.guard_arena_manufactured_card();
 DROP TRIGGER IF EXISTS arena_manufactured_card_no_truncate ON ajine_private.arena_manufactured_cards;
 CREATE TRIGGER arena_manufactured_card_no_truncate BEFORE TRUNCATE ON ajine_private.arena_manufactured_cards FOR EACH STATEMENT EXECUTE FUNCTION ajine_private.guard_arena_manufactured_card();
 `);
 if(process.argv.includes("--apply")){await db.query("COMMIT");console.log("Arena manufacturing registry installed. No cards manufactured.");}
 else{await db.query("ROLLBACK");console.log("Arena manufacturing registry preview passed. No changes committed.");}
}catch(e){await db.query("ROLLBACK");throw e;}finally{await db.end();}
