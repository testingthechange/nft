import test from 'node:test';
import assert from 'node:assert/strict';
import {auditMacroExecutorCredentials} from '../server/macroExecutorCredentialAudit.mjs';

const urls={AJINE_MACRO_AWARD_WRITE_DATABASE_URL:'award',
 AJINE_MACRO_RESERVATION_EXEC_DATABASE_URL:'reservation',
 AJINE_MACRO_HANDOFF_EXEC_DATABASE_URL:'handoff'};
const roles={award:'macro_award_writer_login',reservation:'macro_reservation_executor_login',handoff:'macro_handoff_executor_login'};
function fixture({env=urls,wrongRole=null,policies=[]}={}){
 const queries=[];
 const clientFactory=({connectionString})=>({
  async connect(){},async end(){},
  async query(sql){
   queries.push({connectionString,sql});
   if(sql==='BEGIN READ ONLY'||sql==='COMMIT'||sql==='ROLLBACK')return {rows:[]};
   if(sql.includes('current_database()'))return {rows:[{db:'ajine_nft_postgres',role:wrongRole===connectionString?'wrong_role':roles[connectionString]}]};
   if(sql.includes('has_schema_privilege')||sql.includes('has_function_privilege')||sql.includes('has_table_privilege')){
    const size={award:5,reservation:3,handoff:3}[connectionString];
    return {rows:[Object.fromEntries(Array.from({length:size},(_,i)=>['p'+i,true]))]};
   }
   if(sql.includes('FROM ajine_private.macro_award_policies'))return {rows:policies};
   throw Error('UNEXPECTED_QUERY');
  }
 });
 return {env,queries,clientFactory};
}
test('missing credentials never open a connection',async()=>{
 const f=fixture({env:{}});
 const result=await auditMacroExecutorCredentials(f);
 assert.equal(result.status,'blocked');
 assert.deepEqual(result.blockers,['AWARD_CREDENTIALS_MISSING','RESERVATION_CREDENTIALS_MISSING','HANDOFF_CREDENTIALS_MISSING']);
 assert.equal(result.activationAuthorized,false);
 assert.equal(f.queries.length,0);
});
test('verified role credentials with no approved policy remain blocked',async()=>{
 const f=fixture();const result=await auditMacroExecutorCredentials(f);
 assert.equal(result.identities.award.status,'verified');
 assert.equal(result.identities.reservation.status,'verified');
 assert.equal(result.identities.handoff.status,'verified');
 assert.ok(result.blockers.includes('ORIGINAL_POLICY_MISSING'));
 assert.equal(result.inventoryChanged,false);
});
test('wrong database role blocks the matching credential',async()=>{
 const f=fixture({wrongRole:'reservation'});
 const result=await auditMacroExecutorCredentials(f);
 assert.equal(result.identities.reservation.status,'failed');
 assert.ok(result.blockers.includes('RESERVATION_IDENTITY_OR_PRIVILEGE_FAILED'));
 assert.ok(f.queries.some(q=>q.connectionString==='reservation'&&q.sql==='ROLLBACK'));
});
test('approved policy still does not authorize activation',async()=>{
 const f=fixture({policies:[{generator_source:'original_mystery',version:'draft1',enabled:true,win_basis_points:780,rarity_weights:[{rarity:'Rare',weight:1}]}]});
 const result=await auditMacroExecutorCredentials(f);
 assert.equal(result.status,'credential_and_policy_checks_passed');
 assert.equal(result.activationAuthorized,false);
 assert.equal(result.executionAttempted,false);
});
