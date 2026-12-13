import test from 'node:test';
import assert from 'node:assert/strict';
import {auditMacroOriginalExecution} from '../server/macroOriginalExecutionAudit.mjs';

function fixture({roles=[],policies=false,edition=false,wrongDatabase=false}={}){
 const queries=[];
 const db={async connect(){},async end(){},async query(sql){
  queries.push(sql);
  if(sql.includes('current_database()'))return {rows:[{name:wrongDatabase?'wrong':'ajine_nft_postgres'}]};
  if(sql.includes('FROM pg_roles'))return {rows:roles};
  if(sql.includes('to_regclass'))return {rows:[{policies,decisions:true,handoffs:true,supply:true}]};
  if(sql.includes('has_function_privilege'))return {rows:[{reserve:true,confirm:true,queue_select:true}]};
  if(sql.includes('FROM\n   ajine_private.macro_edition_budget')||sql.includes('FROM\n   ajine_private.macro_edition_budget'))return {rows:[{edition_code:'GLOBAL-MACRO-I',distribution_enabled:edition}]};
  if(sql.includes('count(*)::int'))return {rows:[{queued:0,confirmed:0}]};
  return {rows:[]};
 }};
 return {queries,clientFactory:()=>db};
}
test('live default posture is blocked without writer and policy table',async()=>{
 const f=fixture({roles:[
  {rolname:'macro_reservation_executor_login',rolcanlogin:false},
  {rolname:'macro_handoff_executor_login',rolcanlogin:false}
 ]});
 const result=await auditMacroOriginalExecution({connectionString:'db',clientFactory:f.clientFactory});
 assert.equal(result.status,'blocked');
 assert.equal(result.activationAuthorized,false);
 assert.equal(result.inventoryChanged,false);
 assert.ok(result.blockers.includes('macro_award_writer_login:MISSING'));
 assert.ok(result.blockers.includes('TABLE_POLICIES_MISSING'));
 assert.ok(result.blockers.includes('DISTRIBUTION_DISABLED'));
 assert.ok(!f.queries.some(x=>/INSERT|UPDATE|DELETE|CREATE ROLE/i.test(x)));
});
test('fully present database prerequisites never constitute activation authorization',async()=>{
 const f=fixture({policies:true,edition:true,roles:[
  {rolname:'macro_award_writer_login',rolcanlogin:true},
  {rolname:'macro_reservation_executor_login',rolcanlogin:true},
  {rolname:'macro_handoff_executor_login',rolcanlogin:true}
 ]});
 const result=await auditMacroOriginalExecution({connectionString:'db',clientFactory:f.clientFactory});
 assert.equal(result.status,'database_prerequisites_present');
 assert.equal(result.activationAuthorized,false);
});
test('wrong database fails closed',async()=>{
 const f=fixture({wrongDatabase:true});
 await assert.rejects(auditMacroOriginalExecution({connectionString:'db',clientFactory:f.clientFactory}),/MACRO_AUDIT_DATABASE_MISMATCH/);
 assert.ok(f.queries.includes('ROLLBACK'));
});
test('missing credential fails without querying',async()=>{
 await assert.rejects(auditMacroOriginalExecution({connectionString:''}),/MACRO_AUDIT_DATABASE_REQUIRED/);
});
