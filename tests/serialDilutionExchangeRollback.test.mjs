import test from 'node:test';
import assert from 'node:assert/strict';
import {executeSerialDilutionRollback} from '../server/executeSerialDilutionRollback.mjs';
function fixture({status='serial_submitted',badAccounting=false,commitGuard=true}={}){
 const calls=[];let inserted=[];
 const db={async query(q,args=[]){
  calls.push(q);
  if(q.includes('FOR UPDATE'))return {rows:[{id:3,allocation_status:status,requested_inventory_qty:2,confirmed_inventory_qty:0,macro_transfer_ref:null}]};
  if(q.includes('sum(net_units)'))return {rows:[{n:'39999998'}]};
  if(q.includes('serial_dilution_submissions s'))return {rows:[{collection_code:'NEW',requested_quantity:2,blueprint:[{releaseCode:'NEW-R1',characterCode:'N1',rarityTier:'Rare',quantity:2,frontArtwork:'art'}]}]};
  if(q.includes("j.event_type='OPENING_BALANCE'"))return {rows:['A','B'].map(release_code=>({release_code,character_code:release_code,rarity_tier:'Common',serial_prefix:'STREET-PHARAOHS-'+release_code,first_serial:'STREET-PHARAOHS-'+release_code+'-000000001',last_serial:'STREET-PHARAOHS-'+release_code+'-000000003',on_hand_units:3}))};
  if(q.includes("WHERE event_type='PRINT_CONFIRMED'")||q.includes('SELECT source_release'))return {rows:[]};
  if(q.startsWith('INSERT INTO public.')){inserted=JSON.parse(args[3]);return {rowCount:inserted.length};}
  if(q.includes('count(*)::int AS lines'))return {rows:[{lines:4,debits:2,credits:badAccounting?1:2,returned:2,supplied:2}]};
  if(q.startsWith('UPDATE public.'))return {rowCount:1,rows:[{allocation_status:'confirmed'}]};
  if(q==='SET CONSTRAINTS ALL IMMEDIATE'&&commitGuard)throw Error('SERIAL_DILUTION_COMMIT_DISABLED');
  if(q==='ROLLBACK')inserted=[];
  return {rows:[]};
 }};
 return {db,calls,inserted:()=>inserted};
}
test('balanced conversion is tested and rolled back; commit is forbidden',async()=>{
 const f=fixture();const r=await executeSerialDilutionRollback(f.db,{requestId:3,random:()=>0});
 assert.equal(r.quantity,2);assert.equal(r.supplyBefore,r.supplyAfter);assert.equal(r.commitBlocked,true);assert.equal(r.rolledBack,true);assert.equal(r.executed,false);assert.equal(f.inserted().length,0);
 assert.ok(f.calls.includes('SET CONSTRAINTS ALL IMMEDIATE'));assert.ok(!f.calls.includes('COMMIT'));
});
test('historical confirmation never enters exchange',async()=>{const f=fixture({status:'confirmed'});await assert.rejects(executeSerialDilutionRollback(f.db,{requestId:3}),/NEW_SUBMISSION_REQUIRED/);assert.ok(!f.calls.some(q=>q.startsWith('INSERT')));assert.equal(f.calls.at(-1),'ROLLBACK');});
test('accounting mismatch always rolls back',async()=>{const f=fixture({badAccounting:true});await assert.rejects(executeSerialDilutionRollback(f.db,{requestId:3,random:()=>0}),/ACCOUNTING_MISMATCH/);assert.equal(f.inserted().length,0);assert.ok(!f.calls.some(q=>q.startsWith('UPDATE')));});
test('no deferred guard means failed verification and rollback',async()=>{const f=fixture({commitGuard:false});await assert.rejects(executeSerialDilutionRollback(f.db,{requestId:3,random:()=>0}),/COMMIT_GUARD_FAILED/);assert.equal(f.inserted().length,0);assert.ok(!f.calls.includes('COMMIT'));});
