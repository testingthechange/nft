import test from 'node:test';
import assert from 'node:assert/strict';
import {verifySecondChanceAllocation as verify} from '../server/secondChanceConfirmedLedgerVerifier.mjs';
const id='SC-'+'A'.repeat(64);
const r={second_chance_id:id,reward_mystery_card_id:'reward',original_mystery_card_id:'original',reward_rarity:'Common',macro_allocation_ref:'second-chance:'+id};
const row={second_chance_id:id,reward_id:'reward',original_id:'original',rarity_tier:'Common',allocation_key:r.macro_allocation_ref};
test('checks confirmed ledger identity and parameter binding',async()=>{
 assert.equal(await verify({query:async(sql,args)=>{assert.match(sql,/reward.state='confirmed'/);assert.deepEqual(args,[id,'reward','original','Common',r.macro_allocation_ref]);return {rows:[row]};}},r),true);
});
test('rejects absent or ambiguous ledger evidence',async()=>{
 for(const rows of [[],[row,row]])assert.equal(await verify({query:async()=>({rows})},r),false);
});
test('rejects inconsistent allocation evidence',async()=>{
 for(const patch of [{reward_id:'other'},{rarity_tier:'Rare'},{allocation_key:'other'}])assert.equal(await verify({query:async()=>({rows:[{...row,...patch}]})},r),false);
});
