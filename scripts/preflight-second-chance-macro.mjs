import pg from 'pg';
const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!connectionString)throw Error('CAMPAIGN_DB_REQUIRED');
const db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:15000});
await db.connect();
try{
 await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const name=(await db.query('SELECT current_database() AS name')).rows[0].name;
 if(name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 const schema=(await db.query(`SELECT to_regclass('ajine_private.mystery_release_supply') IS NOT NULL AS supply,
 to_regclass('ajine_private.mystery_distribution_ledger') IS NOT NULL AS ledger,
 to_regprocedure('ajine_private.reserve_mystery_card(text,text,text,uuid,text)') IS NOT NULL AS original_reserve,
 to_regprocedure('ajine_private.reserve_second_chance_mystery_card(text,uuid,uuid)') IS NOT NULL AS reward_reserve`)).rows[0];
 let totals=null, reconciliation=null;
 if(schema.supply&&schema.ledger){
 totals=(await db.query(`SELECT count(*)::text AS releases,coalesce(sum(lifetime_max_supply),0)::text AS capacity,
 coalesce(sum(reserved_count),0)::text AS reserved,coalesce(sum(confirmed_count),0)::text AS confirmed,
 coalesce(sum(lifetime_max_supply-reserved_count-confirmed_count),0)::text AS available
 FROM ajine_private.mystery_release_supply`)).rows[0];
 reconciliation=(await db.query(`SELECT count(*)::text AS mismatches FROM ajine_private.mystery_release_supply s
 LEFT JOIN (SELECT release_id,count(*) FILTER(WHERE state='reserved') AS reserved,
 count(*) FILTER(WHERE state='confirmed') AS confirmed FROM ajine_private.mystery_distribution_ledger GROUP BY release_id) l USING(release_id)
 WHERE s.reserved_count<>coalesce(l.reserved,0) OR s.confirmed_count<>coalesce(l.confirmed,0)`)).rows[0];
 }
 console.log(JSON.stringify({schema,totals,reconciliation,inventoryChanged:false,readyForMigrationReview:!!(schema.supply&&schema.ledger&&schema.original_reserve&&!schema.reward_reserve&&reconciliation?.mismatches==='0'),allocationActivated:false}));
}finally{await db.query('ROLLBACK').catch(()=>{});await db.end();}
