import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const sql = await readFile(new URL('../server/migrations/mystery_global_distribution_ledger.sql',import.meta.url),'utf8');
test('private schema with supply cap and idempotent allocation keys',()=>{
  assert.match(sql,/CREATE TABLE ajine_private\.mystery_release_supply/);
  assert.match(sql,/CHECK \(reserved_count \+ confirmed_count <= lifetime_max_supply\)/);
  assert.match(sql,/allocation_key text NOT NULL UNIQUE/);
  assert.match(sql,/mystery_active_album_copy_unique/);
  assert.match(sql,/mystery_active_registration_unique/);
});
test('reserve, confirm, cancel and confirmed-only counts defined',()=>{
  for(const fn of ['reserve_mystery_card','confirm_mystery_card','cancel_mystery_card'])
    assert.match(sql,new RegExp('CREATE FUNCTION ajine_private\\.'+fn+'\\('));
  assert.match(sql,/WHERE state = 'confirmed'\s+GROUP BY channel, rarity_tier/);
  assert.match(sql,/channel IN \('normal', 'special'\)/);
});
test('no automatic activation and restricted routine privileges',()=>{
  assert.doesNotMatch(sql,/AJINE_Album_Campaigns|nftInternalMintReturn|CREATE TRIGGER/i);
  assert.match(sql,/REVOKE ALL ON FUNCTION ajine_private\.reserve_mystery_card/);
});

test('transaction rollback exercise when installed (NFT_DATABASE_URL required)',{skip:!process.env.NFT_DATABASE_URL},async()=>{
  const pg = await import('pg');
  const {randomUUID}=await import('node:crypto');
  const db = new pg.default.Client({connectionString:process.env.NFT_DATABASE_URL,connectionTimeoutMillis:7000});
  await db.connect();
  try {
    const name=(await db.query('SELECT current_database() AS name')).rows[0].name;
    assert.equal(name,'ajine_nft_postgres');
    const installed=(await db.query("SELECT to_regclass('ajine_private.mystery_release_supply') IS NOT NULL AS installed")).rows[0].installed;
    assert.equal(installed,true,'Run the ledger installer first');
    await db.query('BEGIN');
    const release=randomUUID(), alloc='rollback:'+randomUUID(), album='TEST:'+randomUUID();
    const insert = 'INSERT INTO ajine_private.mystery_release_supply(release_id,rarity_tier,lifetime_max_supply) VALUES($1,$2,$3)';
    await db.query(insert,[release,'Legendary',1]);
    const reserve='SELECT ajine_private.reserve_mystery_card($1,$2,$3,$4,$5,$6) AS id';
    const params=[alloc,'test:'+randomUUID(),album,'COPY-1',release,'special'];
    const id=(await db.query(reserve,params)).rows[0].id;
    assert.equal((await db.query(reserve,params)).rows[0].id,id);
    const confirmed='SELECT ajine_private.confirm_mystery_card($1,$2) AS id';
    assert.equal((await db.query(confirmed,[alloc,'test-mint:'+randomUUID()])).rows[0].id,id);
    const counts=(await db.query("SELECT distributed FROM ajine_private.mystery_confirmed_distribution_counts WHERE channel='special' AND rarity_tier='Legendary'")).rows;
    assert.ok(counts.length>0);
    const supply=(await db.query('SELECT reserved_count,confirmed_count FROM ajine_private.mystery_release_supply WHERE release_id=$1',[release])).rows[0];
    assert.equal(Number(supply.reserved_count),0);
    assert.equal(Number(supply.confirmed_count),1);
  } finally {
    await db.query('ROLLBACK').catch(()=>{});
    await db.end().catch(()=>{});
  }
});
