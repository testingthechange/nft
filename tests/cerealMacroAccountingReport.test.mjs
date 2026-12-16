import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileMacroAccounting} from '../server/cerealMacroAccountingReport.mjs';
const journal=[{accounting_scope:'legacy_macro_supply',event_type:'DILUTION_CONFIRMED',transactions:'1',journal_lines:'7',debits:'100',credits:'100',balanced:true,source_reference:'private'}];
const accounts=[{accounting_scope:'legacy_macro_supply',collection_code:'ROOT',account_code:'DILUTION_SOURCE',debits:'0',credits:'100'},{accounting_scope:'legacy_macro_supply',collection_code:'OTHER',account_code:'DILUTION_DESTINATION',debits:'100',credits:'0'}];
test('verified multi-line dilution is balanced; private fields not returned',()=>{
 const r=reconcileMacroAccounting(journal,accounts);
 assert.equal(r.balanced,true);assert.equal(r.journal[0].lines,7);assert.equal(r.journal[0].source_reference,undefined);
});
test('unbalanced accounts or journal fail closed',()=>{
 assert.throws(()=>reconcileMacroAccounting(journal,[{...accounts[0],credits:'99'},accounts[1]]),/UNRECONCILED/);
 assert.throws(()=>reconcileMacroAccounting([{...journal[0],balanced:false}],accounts),/UNRECONCILED/);
});
test('separate accounting scopes must independently reconcile',()=>{
 assert.throws(()=>reconcileMacroAccounting(journal,[{...accounts[0],accounting_scope:'collection1_serial_inventory'},accounts[1]]),/UNRECONCILED/);
});
