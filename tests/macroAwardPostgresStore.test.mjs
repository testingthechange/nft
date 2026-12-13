import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacroAwardPostgresStore} from '../server/macroAwardPostgresStore.mjs';
function fixture(identity='macro_award_writer_login'){
 const calls=[];const store=createMacroAwardPostgresStore({connectionString:'fixture',clientFactory:()=>({connect:async()=>{},end:async()=>calls.push('END'),query:async(sql)=>{calls.push(sql);return {rows:sql.startsWith('SELECT current_database')?[{name:'ajine_nft_postgres',identity}]:[]};}})});
 return {store,calls};
}
test('commit after registration lock',async()=>{const {store,calls}=fixture();await store.transaction(tx=>tx.lockRegistration('r'));assert.match(calls[2],/pg_advisory_xact_lock/);assert.deepEqual(calls.slice(-2),['COMMIT','END']);});
test('rollback on failure',async()=>{const {store,calls}=fixture();await assert.rejects(store.transaction(()=>{throw Error('failure');}),/failure/);assert.deepEqual(calls.slice(-2),['ROLLBACK','END']);});
test('reject wrong identity',async()=>{const {store,calls}=fixture('admin');await assert.rejects(store.transaction(()=>assert.fail()),/IDENTITY_MISMATCH/);assert.deepEqual(calls.slice(-2),['ROLLBACK','END']);});
