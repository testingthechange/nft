import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLedgerAdjusterProjection as build,
  readLedgerRarityAdjuster as read
} from '../server/ledgerRarityAdjusterConnection.mjs';

const tiers={Common:0.9,Legendary:0.1};
const normal=(common,legendary)=>[
  {channel:'normal',rarity_tier:'Common',distributed:String(common)},
  {channel:'normal',rarity_tier:'Legendary',distributed:String(legendary)}
];

test('empty confirmed ledger retains fixed 20M target, distribution off',()=>{
  const r=build([],tiers);
  assert.equal(r.adjuster.referenceUniverse,20_000_000);
  assert.equal(r.adjuster.expandedUniverse,20_000_000);
  assert.equal(r.adjuster.totalDistributed,0);
  assert.equal(r.adjuster.tiers[1].targetProbability,0.1);
  assert.equal(r.distributionActive,false);
});

test('500 external Legendary confirmations change actual counts, not targets',()=>{
  const r=build([...normal(9000,1000),
    {channel:'special',rarity_tier:'Legendary',distributed:'500'}],tiers);
  assert.equal(r.adjuster.expandedUniverse,20_000_500);
  assert.equal(r.adjuster.tiers[1].overageBalance,450);
  assert.equal(r.adjuster.tiers[1].adjustedProbability,0);
  assert.equal(r.adjuster.tiers[1].targetProbability,0.1);
  assert.equal(r.adjuster.mode,'ledger_read_only');
});

test('5 million special confirmations scale safely',()=>{
  const r=build([...normal(9000,1000),
    {channel:'special',rarity_tier:'Legendary',distributed:'5000000'}],tiers);
  assert.equal(r.adjuster.expandedUniverse,25_000_000);
  assert.equal(r.adjuster.tiers[1].overageBalance,4_500_000);
});

test('fail closed for unknown tiers, duplicates and unsafe counts',()=>{
  assert.throws(()=>build([{channel:'special',rarity_tier:'Secret',distributed:'1'}],tiers),/UNKNOWN_LEDGER/);
  assert.throws(()=>build([...normal(1,0),...normal(1,0)],tiers),/DUPLICATE_LEDGER/);
  assert.throws(()=>build([{channel:'normal',rarity_tier:'Common',
    distributed:'9007199254740992'}],tiers),/UNSAFE_LEDGER_COUNT/);
  assert.throws(()=>build([{channel:'special',rarity_tier:'Legendary',
    distributed:'1'}],{Common:0.8,Legendary:0.1}),/SUM_TO_ONE/);
});

function mockClient({violations='0',rows=[],database='ajine_nft_postgres'}={}) {
  const queries=[];
  return {
    queries,
    async query(sql) {
      queries.push(sql);
      if (sql.startsWith('BEGIN')) return {rows:[]};
      if (sql.includes('current_database()')) return {rows:[{database}]};
      if (sql.includes('AS violations')) return {rows:[{violations}]};
      if (sql.includes('mystery_confirmed_distribution_counts')) return {rows};
      if (sql==='COMMIT' || sql==='ROLLBACK') return {rows:[]};
      throw Error('UNEXPECTED_TEST_SQL');
    }
  };
}

test('read-only transaction uses confirmed view and reconciliation audit',async()=>{
  const client=mockClient({rows:normal(9,1)});
  const r=JSON.parse(await read({tiers,client}));
  assert.equal(r.adjuster.normalDistributed,10);
  assert.equal(r.adjuster.specialDistributed,0);
  assert.equal(r.readOnly,true);
  assert.match(client.queries[0],/REPEATABLE READ READ ONLY/);
  assert.ok(client.queries.some(q=>q.includes('AS violations')));
  assert.ok(client.queries.some(q=>q.includes('mystery_confirmed_distribution_counts')));
  assert.equal(client.queries.at(-1),'COMMIT');
  assert.equal(client.queries.filter(q=>/^(INSERT|UPDATE|DELETE)/.test(q)).length,0);
});

test('reconciliation error aborts read; transaction rolls back',async()=>{
  const client=mockClient({violations:'1'});
  await assert.rejects(()=>read({tiers,client}),/RECONCILIATION_REQUIRED/);
  assert.equal(client.queries.at(-1),'ROLLBACK');
});

test('database identity mismatch aborts read',async()=>{
  const client=mockClient({database:'commercial'});
  await assert.rejects(()=>read({tiers,client}),/WRONG_NFT_DATABASE/);
  assert.equal(client.queries.at(-1),'ROLLBACK');
});
