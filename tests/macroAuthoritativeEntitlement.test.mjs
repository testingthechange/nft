import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacroAuthoritativeEntitlement} from '../server/macroAuthoritativeEntitlement.mjs';
function fixture({rows=[],database='ajine_nft_postgres'}={}){
 const calls=[];
 const api=createMacroAuthoritativeEntitlement({connectionString:'test',clientFactory:()=>({
 connect:async()=>{},end:async()=>{},
 query:async(sql,args)=>{calls.push({sql,args});return {rows:sql.includes('current_database')?[{name:database}]:args?rows:[]};}
 })});
 return {api,calls};
}
const award={decisionId:'d1',registrationId:'r1',source:'original_mystery',won:true,rarityTier:'Common',originalWon:null};
test('original uses persisted award and read-only transaction',async()=>{
 const {api,calls}=fixture({rows:[award]});
 assert.equal((await api.originalMystery('r1')).status,'award_validated');
 assert.equal(calls[0].sql,'BEGIN READ ONLY');
 assert.deepEqual(calls[2].args,['r1','original_mystery']);
 assert.equal(calls.at(-1).sql,'ROLLBACK');
});
test('second chance requires persisted original loss',async()=>{
 const {api}=fixture({rows:[{...award,source:'second_chance',originalWon:false}]});
 assert.equal((await api.secondChance('r1')).reservationAuthorized,false);
});
test('second chance rejects original winner',async()=>{
 const {api}=fixture({rows:[{...award,source:'second_chance',originalWon:true}]});
 await assert.rejects(api.secondChance('r1'),/ORIGINAL_LOSS_REQUIRED/);
});
test('missing award denied',async()=>assert.rejects(fixture().api.originalMystery('r1'),/AUTHORITATIVE_AWARD_NOT_FOUND/));
test('ambiguous award denied',async()=>assert.rejects(fixture({rows:[award,award]}).api.originalMystery('r1'),/AUTHORITATIVE_AWARD_NOT_FOUND/));
test('wrong database denied',async()=>assert.rejects(fixture({database:'other'}).api.originalMystery('r1'),/NFT_DATABASE_MISMATCH/));
