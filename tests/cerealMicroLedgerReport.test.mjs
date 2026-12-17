import test from 'node:test';
import assert from 'node:assert/strict';
import {projectCerealMicroLedger} from '../server/cerealMicroLedgerReport.mjs';
const row=()=>({album_id:'ALBUM-BETA-share_475784',album_title:'Beta Max',edition_number:1,edition_quantity:20000,available_copies:19972,reserved_copies:0,issued_copies:28,held_copies:0,legacy_beta_copies:28,total_debits:20028,total_credits:20028,journal_entries:29,ledger_postings:58,balanced:true,as_of:'2026-12-16T02:00:00Z',accounts:[{account:'edition_supply',debits:0,credits:20000},{account:'available',debits:20000,credits:28},{account:'issued',debits:28,credits:0}],source_reference:'not public'});
test('projects balanced totals and no raw journal identifiers',()=>{const a=projectCerealMicroLedger([row()]).albums[0];assert.equal(a.available,19972);assert.equal(a.balanced,true);assert.equal(a.accounts.length,5);assert.equal(a.source_reference,undefined);});
test('rejects wrong balances, malformed units and unknown accounts',()=>{for(const f of [r=>r.available_copies++,r=>r.balanced=false,r=>r.accounts[0].credits--,r=>r.accounts.push({account:'unknown',debits:0,credits:0}),r=>r.issued_copies=null]){const r=row();f(r);assert.throws(()=>projectCerealMicroLedger([r]));}});

test('projects only the existing generator edition color; old views remain readable',()=>{
 const r=row();r.backside_color='#ffc23b';let a=projectCerealMicroLedger([r]).albums[0];assert.equal(a.backsideColor,'#FFC23B');
 delete r.backside_color;assert.equal(projectCerealMicroLedger([r]).albums[0].backsideColor,null);
 r.backside_color='invalid';assert.equal(projectCerealMicroLedger([r]).albums[0].backsideColor,null);
});

test('confirmed edition burn totals are aggregate, bounded and optional on prior view versions',()=>{
 let r=row();r.edition_burned_copies='2';r.early_burned_copies=2;r.burn_transaction_hash='not public';
 let a=projectCerealMicroLedger([r]).albums[0];assert.equal(a.editionBurned,2);assert.equal(a.earlyBurned,2);assert.equal(a.burn_transaction_hash,undefined);
 assert.equal(projectCerealMicroLedger([row()]).albums[0].editionBurned,null);
 for(const [total,early] of [[29,2],[1,2],[25,21],[-1,0]]){r=row();r.edition_burned_copies=total;r.early_burned_copies=early;assert.throws(()=>projectCerealMicroLedger([r]));}
});
