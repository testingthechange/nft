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
 CREATE TABLE IF NOT EXISTS public.ajine_campaign_ceiling_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 campaign_id integer NOT NULL,
 advertised_maximum integer NOT NULL,
 previous_ceiling integer NOT NULL,
 revised_ceiling integer NOT NULL,
 opened_pool integer NOT NULL,
 revised_at timestamptz NOT NULL DEFAULT now()
 );
 CREATE OR REPLACE FUNCTION public.ajine_guard_campaign_ceiling() RETURNS trigger LANGUAGE plpgsql AS $guard$
 BEGIN
 IF OLD.status='published' OR OLD.edition_locked IS TRUE THEN
 IF NEW.advertised_maximum IS DISTINCT FROM OLD.advertised_maximum THEN RAISE EXCEPTION 'Advertised maximum is immutable'; END IF;
 IF NEW.current_pool_size IS NULL OR NEW.current_pool_size < OLD.current_pool_size THEN RAISE EXCEPTION 'Opened pool cannot shrink'; END IF;
 IF NEW.campaign_ceiling IS NULL OR NEW.campaign_ceiling < NEW.current_pool_size OR NEW.campaign_ceiling > OLD.advertised_maximum THEN RAISE EXCEPTION 'Ceiling outside allowed range'; END IF;
 IF OLD.edition_locked IS TRUE AND (NEW.edition_locked IS DISTINCT FROM TRUE OR NEW.campaign_ceiling IS DISTINCT FROM OLD.campaign_ceiling OR NEW.current_pool_size IS DISTINCT FROM OLD.current_pool_size OR NEW.final_edition_size IS DISTINCT FROM OLD.final_edition_size) THEN RAISE EXCEPTION 'Edition is locked'; END IF;
 IF NEW.status IS DISTINCT FROM OLD.status THEN RAISE EXCEPTION 'Published campaign status cannot change through this guard'; END IF;
 IF NEW.campaign_ceiling IS DISTINCT FROM OLD.campaign_ceiling THEN
 NEW.ceiling_revised_at=now();
 INSERT INTO public.ajine_campaign_ceiling_history(campaign_id,advertised_maximum,previous_ceiling,revised_ceiling,opened_pool,revised_at) VALUES(OLD.id,OLD.advertised_maximum,OLD.campaign_ceiling,NEW.campaign_ceiling,NEW.current_pool_size,NEW.ceiling_revised_at);
 ELSE NEW.ceiling_revised_at=OLD.ceiling_revised_at;
 END IF;
 END IF;
 RETURN NEW;
 END;
 $guard$;
 DROP TRIGGER IF EXISTS ajine_campaign_ceiling_guard ON public."AJINE_Campaigns";
 CREATE TRIGGER ajine_campaign_ceiling_guard BEFORE UPDATE ON public."AJINE_Campaigns" FOR EACH ROW EXECUTE FUNCTION public.ajine_guard_campaign_ceiling();
 `);
 if(process.argv.includes("--apply")){await db.query("COMMIT");console.log("Campaign ceiling guard installed. Existing campaign values unchanged.");}
 else{await db.query("ROLLBACK");console.log("Campaign ceiling guard preview passed; no changes committed.");}
}catch(e){await db.query("ROLLBACK");throw e;}finally{await db.end();}
