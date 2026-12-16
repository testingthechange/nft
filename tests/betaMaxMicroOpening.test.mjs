import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOpening} from '../scripts/post-beta-max-micro-opening.mjs';
const input=()=>({edition:{id:1,album_id:'ALBUM-BETA-share_475784',edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000},source:{counter:28,productionCounterCount:0,arenaLedgerCount:0,activeArenaSlotCount:0,registrations:Array.from({length:28},(_,i)=>({id:String(i+1),copy_number:i+1,ownership_status:'sandbox_test_only',arena_slot_number:0,registered_at:'2026-11-27T00:00:00Z'}))},nftRegistrations:[7,9,10,25].map(n=>({registration_id:String(n),album_copy_number:'COPY-BETA-'+n,registration_status:'verified'})),asOf:'2026-12-16T02:00:00Z'});
test('reconciles opening and all 28 legacy copies into balanced reports',()=>{
 const result=buildOpening(input()),r=result.rows;
 assert.equal(result.available,19972);assert.equal(result.nextExpectedCopy,29);
 assert.equal(result.verifiedNftRegistrations,4);assert.equal(r.Micro_Journal.length,29);assert.equal(r.Micro_Ledger.length,58);assert.equal(r.Micro_Copy_Log.length,28);
 assert.equal(r.Micro_Inventory[0].issued_copies,28);
 for(const j of r.Micro_Journal){const p=r.Micro_Ledger.filter(x=>x.journal_entry===j.id);assert.equal(p.length,2);assert.equal(p.reduce((s,x)=>s+x.debit_units-x.credit_units,0),0);}
 assert.deepEqual(result,buildOpening(input()));
});
test('changed, duplicate or production history fails closed',()=>{
 for(const mutate of [i=>i.source.counter=29,i=>i.source.registrations[1].copy_number=1,i=>i.source.productionCounterCount=1,i=>i.source.activeArenaSlotCount=1,i=>i.nftRegistrations[0].registration_id='99',i=>i.edition.edition_quantity=10000]){
  const i=input();mutate(i);assert.throws(()=>buildOpening(i));
 }
});
