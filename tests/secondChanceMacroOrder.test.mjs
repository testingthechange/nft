import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {confirmSecondChanceMacroOrder} from '../server/macro/confirmSecondChanceMacroOrder.mjs';
import {selectAvailableCollection1Candidate} from '../server/macro/collection1AvailableSelector.mjs';
const secret='test-only-secret-'.repeat(3);
const hash=b=>createHash('sha256').update(b).digest('hex');
const makeDb=()=>{
 const releases=Array.from({length:13},(_,i)=>{
  const code='TEST-'+String(i+1).padStart(2,'0'),prefix='STREET-PHARAOHS-'+code;
  return {release_code:code,character_code:'C'+i,rarity_tier:i>=11?'Common':'Rare',serial_prefix:prefix,first_serial:prefix+'-000000001',last_serial:prefix+'-000000030'};
 });
 let journal=[],registry=[],snapshot,artReads=0,failArtAt=Infinity;
 const db={get journal(){return journal},get registry(){return registry},set failArtAt(n){failArtAt=n},async query(q,p=[]){
 const rows=r=>({rows:r});
 if(q==='BEGIN'){snapshot=structuredClone({journal,registry});return rows([])}
 if(q==='COMMIT'){snapshot=null;return rows([])}
 if(q==='ROLLBACK'){({journal,registry}=snapshot);snapshot=null;return rows([])}
 if(q.includes('pg_advisory_xact_lock'))return rows([]);
 if(q.includes('FROM public."AJINE_Second_Chance_Registry"'))return rows(registry.filter(r=>r.macro_request_id===p[0]));
 if(q.includes('macro_official_journal')){
  const j=journal.filter(r=>r.source_reference.startsWith(p[0]));
  return rows(['base','bonus'].map(kind=>{const n=j.filter(r=>r.source_reference.includes(':'+kind+':')).length;return {event_type:'SECOND_CHANCE_'+kind.toUpperCase()+'_CONFIRMED',lines:n*2,debits:n,credits:n};}));
 }
 if(q.includes('left(source_reference'))return rows(journal.filter(r=>r.source_reference.startsWith(p[0])));
 if(q.includes('JOIN ajine_private.collection1_inventory_balances'))return rows(releases.map(r=>({...r,on_hand_units:30-journal.filter(j=>j.release_code===r.release_code).length})));
 if(q.includes('ORDER BY card_serial_id'))return rows(journal.filter(j=>j.release_code===p[0]).sort((a,b)=>a.card_serial_id.localeCompare(b.card_serial_id)));
 if(q.includes('Dilution_Serial_Log'))return rows([]);
 if(q.includes('collection1_artwork_serial_ranges')){
  if(++artReads===failArtAt)throw Error('ARTWORK_TEST_FAILURE');
  const r=releases.find(r=>r.release_code===p[0]),b=Buffer.from(r.character_code);
  return rows([{pair_sha256:'pair',front_bytes:b,back_bytes:b,pair_data:{frontSha256:hash(b),backSha256:hash(b),characterCode:r.character_code,collectionCode:'STREET-PHARAOHS',frontArtwork:'front',backArtwork:'back'}}]);
 }
 if(q.includes('WHERE event_key=$1'))return rows(journal.filter(j=>'macro-print:'+j.source_reference===p[0]));
 if(q.includes('SELECT serial_prefix,first_serial,last_serial'))return rows(releases.filter(r=>r.release_code===p[0]&&r.character_code===p[1]&&r.rarity_tier===p[2]));
 if(q.includes('SELECT on_hand_units'))return rows([{on_hand_units:30-journal.filter(j=>j.release_code===p[0]).length}]);
 if(q.includes('INSERT INTO ajine_private.collection1_inventory_journal')){
  assert.match(q,/'PRINTED_CARDS',1,0/);assert.match(q,/'INVENTORY_ASSET',0,1/);
  const [transaction_id,event,release_code,character_code,rarity_tier,prefix,source_reference,card_serial_id]=p;
  assert.equal(event,'macro-print:'+source_reference);
  assert.ok(!journal.some(j=>j.card_serial_id===card_serial_id||j.source_reference===source_reference));
  journal.push({transaction_id,release_code,character_code,rarity_tier,source_reference,card_serial_id});return rows([]);
 }
 if(q.includes('INSERT INTO public."AJINE_Second_Chance_Registry"')){
  const [second_chance_id,macro_request_id,original_mystery_card_id,reward_mystery_card_id,macro_allocation_ref,reward_rarity]=p;
  if(macro_request_id.includes(':ROLLBACK-'))assert.ok(Number.isInteger(p[6])&&p[6]<0);else assert.equal(p.length,6);
  registry.push({second_chance_id,macro_request_id,original_mystery_card_id,reward_mystery_card_id,macro_allocation_ref,reward_rarity,status:'assigned',assigned_at:'now'});return rows([]);
 }
 throw Error('Unexpected query '+q);
 }};return db;
};
test('Common only mode preserves normal selector default and eligible uniform bounds',async()=>{
 const db=makeDb();
 const normal=await selectAvailableCollection1Candidate({db,random:n=>{assert.equal(n,390);return 0}});
 const common=await selectAvailableCollection1Candidate({db,selection:'common',random:n=>{assert.equal(n,60);return 0}});
 assert.equal(normal.rarityTier,'Rare');assert.equal(common.rarityTier,'Common');
});
test('10 paired products post 20 distinct prints, 10 Common bases and 10 normal bonuses, then replay without stock change',async()=>{
 const db=makeDb(),request={roomId:'ROOM-1',count:10,secret};
 const a=await confirmSecondChanceMacroOrder(db,request);
 assert.equal(a.confirmedInventoryUnits,20);assert.equal(db.journal.length,20);
 assert.equal(db.registry.length,10);assert.equal(a.roomDispatched,false);assert.equal(a.minted,false);
 assert.ok(db.journal.slice(0,10).every(j=>j.rarity_tier==='Common'));
 assert.ok(db.journal.slice(10).every(j=>j.source_reference.includes(':bonus:')));
 assert.equal(new Set(db.journal.map(j=>j.card_serial_id)).size,20);
 const b=await confirmSecondChanceMacroOrder(db,request);
 assert.deepEqual(a.products,b.products);assert.equal(b.inventoryChanged,false);assert.equal(db.journal.length,20);
 await assert.rejects(confirmSecondChanceMacroOrder(db,{...request,count:9}),/RECONCILIATION_REQUIRED/);
 assert.equal(db.registry.length,10);
});
test('bonus failure rolls back every base print and pair record',async()=>{
 const db=makeDb();db.failArtAt=11;
 await assert.rejects(confirmSecondChanceMacroOrder(db,{roomId:'ROOM-2',count:10,secret}),/ARTWORK_TEST_FAILURE/);
 assert.equal(db.journal.length,0);assert.equal(db.registry.length,0);
});
test('wrong registry pair cannot be replayed or redrawn',async()=>{
 const db=makeDb(),request={roomId:'ROOM-3',count:1,secret};
 await confirmSecondChanceMacroOrder(db,request);
 db.registry[0].reward_mystery_card_id='wrong';
 await assert.rejects(confirmSecondChanceMacroOrder(db,request),/READBACK_FAILED/);
 assert.equal(db.journal.length,2);
});

test('guarded rollback exercises both official posting sides without committing registry or journal rows',async()=>{
 const db=makeDb(),request={roomId:'ROLLBACK-TEST',count:10,secret,dryRun:true};
 const r=await confirmSecondChanceMacroOrder(db,request);
 assert.equal(r.rolledBack,true);assert.equal(r.confirmedInventoryUnits,0);assert.equal(r.wouldConfirmInventoryUnits,20);
 assert.equal(r.accounting.reduce((n,x)=>n+x.lines,0),40);
 assert.equal(r.inventoryChanged,false);assert.equal(db.journal.length,0);assert.equal(db.registry.length,0);
 await assert.rejects(confirmSecondChanceMacroOrder(db,{...request,dryRun:false}),/MODE_MISMATCH/);
 await assert.rejects(confirmSecondChanceMacroOrder(db,{...request,roomId:'REAL-ROOM'}),/MODE_MISMATCH/);
});
