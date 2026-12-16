import test from 'node:test';
import assert from 'node:assert/strict';
import {readArenaRegistrationEdition,validateArenaRegistrationSnapshot} from '../server/arenaRegistrationEditionRead.mjs';
const micro={editionId:7,editionNumber:2,quantity:500,firstCopy:1001,lastCopy:1500,backsideColor:'#E5E7EB'};
const reg={arena_slot_number:3,micro_edition_snapshot:micro,copy_number:1234,share_id:'share_12',order_number:'order',clerk_user_id:'user_a',stripe_session_id:'cs_test_a',transaction_number:'pi_a',amount_cents:5000};
const row={micro_edition_snapshot:micro,capacity:100,ceiling:200,manifest_id:'pub'};
test('arena readback is attached to the exact paid copy and room',async()=>{assert.deepEqual(await readArenaRegistrationEdition({query:async(sql,args)=>{assert.match(sql,/o.status='paid'/);assert.deepEqual(args,['share_12','order','user_a','cs_test_a','pi_a',3,1234,5000]);return {rows:[row]};}},reg),{slotNumber:3,manifestId:'pub',roomCeiling:200,roomCapacity:100});});
test('no silent admission for incorrect edition, slot, missing assignment',async()=>{for(const rows of [[],[row,row],[{...row,micro_edition_snapshot:{...micro,editionId:8}}],[{...row,capacity:2}]])await assert.rejects(readArenaRegistrationEdition({query:async()=>({rows})},reg),/READBACK_FAILED/);assert.throws(()=>validateArenaRegistrationSnapshot(micro,1501),/EDITION_INVALID/);});
test('legacy and Standard evidence remain unchanged',async()=>{const db={query:()=>{throw Error('unexpected query')}};assert.equal(await readArenaRegistrationEdition(db,{...reg,micro_edition_snapshot:null}),null);assert.equal(await readArenaRegistrationEdition(db,{...reg,arena_slot_number:0}),null);});
