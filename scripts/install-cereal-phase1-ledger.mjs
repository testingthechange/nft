/**
 * Phase 1 installation for Collection 1 ledger + Cereal transaction feed.
 *
 * Dry-run by default. In one SERIALIZABLE transaction:
 * 1) install the Collection 1 journal and Cereal read-only views;
 * 2) post one balanced opening-balance transaction per Collection 1 release.
 *
 * This does not create card rows, enable Macro, or change release capacity.
 */
import pg from 'pg';
import {readFile} from 'node:fs/promises';

const connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL;
const apply=process.argv.includes('--apply');
if(!connectionString)throw Error('AJINE_CAMPAIGN_DATABASE_URL_REQUIRED');
if(apply&&process.env.AJINE_CONFIRM_CEREAL_PHASE1_INSTALL!=='YES')
 throw Error('AJINE_CONFIRM_CEREAL_PHASE1_INSTALL=YES_REQUIRED');

const db=new pg.Client({
 connectionString,connectionTimeoutMillis:7000,statement_timeout:60000,
 ssl:process.env.PGSSLMODE==='require'?{rejectUnauthorized:false}:undefined
});
let inTx=false;
try{
 await db.connect();
 await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
 inTx=true;
 const identity=(await db.query('SELECT current_database() AS name')).rows[0];
 if(identity?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');

 for(const path of [
  '../server/migrations/collection1_inventory_journal.sql',
  '../server/migrations/cereal_collection1_ledger_transactions.sql',
  '../server/migrations/cereal_collection1_readonly_report.sql'
 ]){
  const sql=await readFile(new URL(path,import.meta.url),'utf8');
  await db.query(sql.replace(/^BEGIN;\s*/i,'').replace(/\s*COMMIT;\s*$/i,''));
 }

 const {rows}=await db.query(`
  SELECT r.release_code,r.rarity_tier,r.lifetime_max_supply,
    r.collection_serial_prefix,r.collection_serial_first,r.collection_serial_last,
    r.collection_serial_count,ch.character_code,c.collection_code
  FROM public."AJINE_Master_Releases" r
  JOIN public."AJINE_Characters" ch ON ch.id=r.character
  JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
  WHERE c.collection_code='STREET-PHARAOHS'
  ORDER BY r.release_code
  FOR UPDATE OF r
 `);
 if(rows.length!==13)throw Error('COLLECTION1_RELEASE_COUNT_NOT_13');
 if(rows.some(r=>r.collection_code!=='STREET-PHARAOHS'||
  !r.collection_serial_prefix||!r.collection_serial_first||!r.collection_serial_last||
  Number(r.collection_serial_count)!==Number(r.lifetime_max_supply)))
  throw Error('COLLECTION1_SERIAL_RANGES_NOT_VERIFIED');
 const total=rows.reduce((s,r)=>s+Number(r.lifetime_max_supply),0);
 if(total!==40_000_000)throw Error('COLLECTION1_TOTAL_NOT_40000000');

 const opening=await db.query(`
  WITH releases AS MATERIALIZED (
   SELECT r.release_code,r.rarity_tier,r.lifetime_max_supply::bigint AS quantity,
    r.collection_serial_prefix,r.collection_serial_first,r.collection_serial_last,
    ch.character_code,
    gen_random_uuid() AS transaction_id
   FROM public."AJINE_Master_Releases" r
   JOIN public."AJINE_Characters" ch ON ch.id=r.character
   JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
   WHERE c.collection_code='STREET-PHARAOHS'
  ), lines AS (
   SELECT transaction_id,1::smallint AS line_number,
    'BLOCK1-OPENING:'||release_code||':DEBIT' AS event_key,
    'OPENING_BALANCE'::text AS event_type,'INVENTORY_ASSET'::text AS account_code,
    quantity AS debit_units,0::bigint AS credit_units,release_code,character_code,rarity_tier,
    collection_serial_prefix AS serial_prefix,collection_serial_first AS first_serial,
    collection_serial_last AS last_serial,NULL::text AS card_serial_id
   FROM releases
   UNION ALL
   SELECT transaction_id,2::smallint,
    'BLOCK1-OPENING:'||release_code||':CREDIT',
    'OPENING_BALANCE','OPENING_INVENTORY_EQUITY',
    0::bigint,quantity,release_code,character_code,rarity_tier,
    collection_serial_prefix,collection_serial_first,collection_serial_last,NULL::text
   FROM releases
  )
  INSERT INTO ajine_private.collection1_inventory_journal(
   transaction_id,line_number,event_key,event_type,account_code,
   debit_units,credit_units,collection_code,release_code,character_code,
   rarity_tier,serial_prefix,first_serial,last_serial,card_serial_id,
   source_reference,occurred_at
  )
  SELECT transaction_id,line_number,event_key,event_type,account_code,
   debit_units,credit_units,'STREET-PHARAOHS',release_code,character_code,
   rarity_tier,serial_prefix,first_serial,last_serial,card_serial_id,
   'BLOCK-1:OPENING-INVENTORY',now()
  FROM lines
  ON CONFLICT(event_key,line_number) DO NOTHING
  RETURNING transaction_id,line_number,event_key
 `);

 const {rows:check}=await db.query(`
  SELECT count(*)::int AS journal_lines,
   count(DISTINCT transaction_id)::int AS release_transactions,
   sum(debit_units)::bigint AS total_debits,
   sum(credit_units)::bigint AS total_credits,
   count(*) FILTER(WHERE collection_code<>'STREET-PHARAOHS')::int AS out_of_scope
  FROM ajine_private.collection1_inventory_journal
  WHERE event_type='OPENING_BALANCE' AND source_reference='BLOCK-1:OPENING-INVENTORY'
 `);
 const result={
  mode:apply?'apply':'dry_run',
  collectionCode:'STREET-PHARAOHS',
  releaseCount:rows.length,
  expectedOpeningUnits:total,
  openingJournalLines:26,
  newlyInsertedLines:opening.rowCount,
  existingOrNewJournalLines:check[0].journal_lines,
  releaseTransactions:check[0].release_transactions,
  debitUnits:String(check[0].total_debits),
  creditUnits:String(check[0].total_credits),
  balanced:String(check[0].total_debits)===String(check[0].total_credits),
  outOfScopeRows:check[0].out_of_scope,
  individualCardRowsCreated:0,
  macroEnabled:false
 };
 if(result.openingJournalLines!==result.existingOrNewJournalLines||
  result.releaseTransactions!==13||result.debitUnits!=='40000000'||
  result.creditUnits!=='40000000'||!result.balanced||result.outOfScopeRows!==0)
  throw Error('CEREAL_PHASE1_OPENING_LEDGER_VALIDATION_FAILED');
 console.log(JSON.stringify(result,null,2));
 if(apply){await db.query('COMMIT');inTx=false;console.log('PASS: Collection 1 opening debit/credit ledger posted.');}
 else{await db.query('ROLLBACK');inTx=false;console.log('DRY RUN ONLY. Schema and opening entries rolled back.');}
}catch(error){
 if(inTx)await db.query('ROLLBACK').catch(()=>{});
 console.error('CEREAL_PHASE1_LEDGER_INSTALL_FAILED:',error.message);
 process.exitCode=1;
}finally{await db.end().catch(()=>{});}
