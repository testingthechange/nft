import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectArenaSecondChanceReadiness} from '../server/arenaSecondChanceLiveReadiness.mjs';

function fakeDb({database='ajine_nft_postgres',campaign={id:42,drop_execution_status:'manufactured',drop_execution_id:'execution',drop_verified_paid_quantity:3},census={records:3,distinct_seats:3,distinct_executions:1},matched=3}={}) {
  const commands=[];
  const db={
    async connect(){},
    async end(){},
    async query(sql,params){
      commands.push(sql);
      if(sql.includes('current_database()')) return {rows:[{name:database}]};
      if(sql.includes('FROM public."AJINE_Campaigns"')) return {rows:campaign?[campaign]:[]};
      if(sql.includes('count(DISTINCT purchase_slot)')) return {rows:[{records:census.records,distinct_seats:census.distinct_seats,distinct_executions:census.distinct_executions}]};
      if(sql.includes('count(*)::integer AS matched')) return {rows:[{matched}]};
      return {rows:[]};
    },
  };
  return {clientFactory:()=>db,commands};
}
test('manufactured Arena still blocked without finalized Micro and Macro evidence',async()=>{
 const f=fakeDb();
 const result=await inspectArenaSecondChanceReadiness(42,{connectionString:'mock',clientFactory:f.clientFactory});
 assert.equal(result.dropVerified,true);
 assert.equal(result.readyForSecondChanceSelection,false);
 assert.equal(result.finalizedMicroMacroResultsAvailable,false);
 assert.equal(result.reason,'FINALIZED_MICRO_MACRO_RESULTS_NOT_CONNECTED');
 assert.equal(result.secondChanceIdsIssued,0);
 assert.equal(result.inventoryChanged,false);
 assert.equal(f.commands[0],'BEGIN READ ONLY');
 assert.ok(f.commands.includes('ROLLBACK'));
 assert.ok(!f.commands.some(sql=>/^(INSERT|UPDATE|DELETE) /i.test(sql)));
});
test('inconsistent Arena drop is blocked',async()=>{
 const f=fakeDb({matched:2});
 const r=await inspectArenaSecondChanceReadiness(42,{connectionString:'mock',clientFactory:f.clientFactory});
 assert.equal(r.dropVerified,false);
 assert.equal(r.reason,'ARENA_DROP_NOT_VERIFIED_MANUFACTURED');
});
test('wrong database rejected without writing',async()=>{
 const f=fakeDb({database:'wrong'});
 await assert.rejects(()=>inspectArenaSecondChanceReadiness(42,{connectionString:'mock',clientFactory:f.clientFactory}),/NFT_DATABASE_MISMATCH/);
 assert.ok(f.commands.includes('ROLLBACK'));
});
