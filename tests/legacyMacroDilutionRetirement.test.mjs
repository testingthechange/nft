import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readDueMacroInjections,executeScheduledInjection,startMacroScheduledInjection} from '../server/macroScheduledInjection.mjs';
test('old scheduler entry points cannot query or write even when called directly',async()=>{
 const client={query:()=>assert.fail('legacy query invoked')};
 await assert.rejects(readDueMacroInjections(client),/LEGACY_MACRO_SCHEDULED_DILUTION_RETIRED/);
 await assert.rejects(executeScheduledInjection(client,{}),/LEGACY_MACRO_SCHEDULED_DILUTION_RETIRED/);
 assert.throws(startMacroScheduledInjection,/LEGACY_MACRO_SCHEDULED_DILUTION_RETIRED/);
});
test('server no longer starts the old scheduler; migration only retires legacy functions and UI metadata',async()=>{
 const index=await readFile(new URL('../server/index.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(index,/startMacroScheduledInjection|AJINE_MACRO_SCHEDULER_ENABLED/);
 const sql=await readFile(new URL('../server/migrations/retire_legacy_macro_dilution.sql',import.meta.url),'utf8');
 assert.equal(sql.match(/RAISE EXCEPTION 'LEGACY_MACRO_DILUTION_RETIRED_USE_SERIAL_SUBMISSION'/g)?.length,2);
 assert.doesNotMatch(sql,/\b(?:DELETE\s+FROM|DROP\s+TABLE|TRUNCATE|INSERT\s+INTO)\b/i);
 assert.match(sql,/WHERE collection='AJINE_Macro_Allocation_Requests' AND field IN \('scheduled_injection_at','scheduler_enabled'\)/);
});
