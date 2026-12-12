// Explicit one-shot NFT database installer; dry-run by default.
// No demo data, no auto-run from deploy, no connection to live distribution.
// Apply only after inspection and explicit environment confirmation.
import pg from 'pg';
import {readFile} from 'node:fs/promises';

const database = 'ajine_nft_postgres';
const url = process.env.NFT_DATABASE_URL;
const apply = process.argv.includes('--apply');
if (!url || !/^postgres(ql)?:\/\//.test(url))
  throw Error('NFT_DATABASE_URL_REQUIRED');

const client = new pg.Client({
  connectionString:url,
  connectionTimeoutMillis:7000,
  statement_timeout:30000
});
const expected = {
  supply:'ajine_private.mystery_release_supply',
  ledger:'ajine_private.mystery_distribution_ledger',
  counts:'ajine_private.mystery_confirmed_distribution_counts'
};
async function inspect() {
  const r = await client.query(`SELECT
    to_regclass($1) IS NOT NULL AS supply,
    to_regclass($2) IS NOT NULL AS ledger,
    to_regclass($3) IS NOT NULL AS counts,
    to_regprocedure('ajine_private.reserve_mystery_card(text,text,text,text,uuid,text)') IS NOT NULL AS reserve_fn,
    to_regprocedure('ajine_private.confirm_mystery_card(text,text)') IS NOT NULL AS confirm_fn,
    to_regprocedure('ajine_private.cancel_mystery_card(text)') IS NOT NULL AS cancel_fn`,
    [expected.supply,expected.ledger,expected.counts]);
  return r.rows[0];
}
try {
  await client.connect();
  const db = (await client.query('SELECT current_database() AS database')).rows[0].database;
  if (db !== database) throw Error('WRONG_DATABASE: '+db);
  const before = await inspect();
  const ready = Object.values(before).every(Boolean);
  const empty = Object.values(before).every(value => value === false);
  console.log(JSON.stringify({database,apply,before,recordsCreated:0,distributionActive:false},null,2));
  if (!apply) {
    console.log(ready?'PASS: Ledger already installed':'DRY_RUN_ONLY: no database changes');
  } else {
    if (!empty && !ready) throw Error('PARTIAL_LEDGER_INSTALL_REVIEW_REQUIRED');
    if (ready) {
      console.log('PASS: Global distribution ledger already installed');
    } else {
      if (process.env.AJINE_CONFIRM_MYSTERY_LEDGER_INSTALL !== 'YES')
        throw Error('AJINE_CONFIRM_MYSTERY_LEDGER_INSTALL=YES_REQUIRED');
      const sql = await readFile(
        new URL('../server/migrations/mystery_global_distribution_ledger.sql',import.meta.url),
        'utf8'
      );
      await client.query(sql);
      const after = await inspect();
      if (!Object.values(after).every(Boolean)) throw Error('LEDGER_INSTALL_READBACK_FAILED');
      const count = await client.query('SELECT count(*)::int AS count FROM ajine_private.mystery_distribution_ledger');
      if (count.rows[0].count !== 0) throw Error('UNEXPECTED_LEDGER_ROWS');
      console.log('PASS: Global distribution ledger installed; records=0; distributionActive=false');
    }
  }
} catch (e) {
  console.error('LEDGER_INSTALL_FAILED:',String(e.message).replace(/postgres(?:ql)?:\/\/[^\s]+/g,'[REDACTED]'));
  process.exitCode=1;
} finally {
  await client.end().catch(()=>{});
}
