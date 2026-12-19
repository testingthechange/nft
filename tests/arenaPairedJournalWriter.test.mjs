import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dryRunPairedArenaJournal} from '../server/arenaPairedJournalWriter.mjs';
import {selectAvailableCollection1Candidate} from '../server/macro/collection1AvailableSelector.mjs';
const migrationSql=await readFile(new URL('../server/migrations/arena_paired_inventory_journal.sql',import.meta.url),'utf8');
test('reject wrong database and rollback; never commit',async()=>{
 const calls=[];
 const db={query:async sql=>{calls.push(sql);return {rows:[{name:'wrong'}]};}};
 await assert.rejects(dryRunPairedArenaJournal(db,{migrationSql}),/NFT_DB_MISMATCH/);
 assert.deepEqual(calls,['BEGIN','SELECT current_database() AS name','ROLLBACK']);
});
test('rollback on migration failure before any room write',async()=>{
 const calls=[];
 const db={query:async sql=>{calls.push(sql);if(sql===migrationSql)throw Error('migration failure');return {rows:[{name:sql.includes('current_database')?'ajine_nft_postgres':null}]};}};
 await assert.rejects(dryRunPairedArenaJournal(db,{migrationSql}),/migration failure/);
 assert.equal(calls.at(-1),'ROLLBACK');assert.ok(!calls.some(s=>s==='COMMIT'||s.startsWith('INSERT INTO public."Arena_Rooms"')));
});
test('active reserved serial is excluded by the same selector query used by Standard',async()=>{
 const ranges=Array.from({length:13},(_,i)=>{const release='R'+i,prefix='STREET-PHARAOHS-'+release;return {release_code:release,character_code:'C'+i,rarity_tier:i===0?'Common':'Rare',serial_prefix:prefix,first_serial:prefix+'-000000001',last_serial:prefix+'-000000005',on_hand_units:i===0?3:5};});
 const db={query:async(sql,args)=>{if(sql.includes('OPENING_BALANCE'))return {rows:ranges};assert.match(sql,/ARENA_ROOM_RESERVED/);assert.match(sql,/ARENA_ROOM_RELEASED/);assert.match(sql,/ARENA_ROOM_CLAIM_TRANSFER/);return {rows:args[0]==='R0'?[{card_serial_id:'STREET-PHARAOHS-R0-000000001'},{card_serial_id:'STREET-PHARAOHS-R0-000000003'}]:[]};}};
 assert.equal((await selectAvailableCollection1Candidate({db,selection:'common',random:()=>0})).cardSerialId,'STREET-PHARAOHS-R0-000000002');
 assert.equal((await selectAvailableCollection1Candidate({db,selection:'common',random:()=>1})).cardSerialId,'STREET-PHARAOHS-R0-000000004');
});
test('migration preserves legacy print shape and installs active-pair exclusions',()=>{
 assert.match(migrationSql,/PRINT_CONFIRMED/);assert.match(migrationSql,/RESERVED_CARDS/);assert.match(migrationSql,/WHERE state IN \('reserved','issued'\)/);assert.match(migrationSql,/guard_arena_reserved_macro_print/);assert.match(migrationSql,/guard_arena_reserved_dilution/);
});
