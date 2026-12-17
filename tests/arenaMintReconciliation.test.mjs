import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classifyHeldArenaMint,arenaMintFailureCode,uncertainMintHash} from '../server/arenaMintReconciliation.mjs';
const row={status:'reconciliation_required',transaction_hash:null,token_id:null};
const clear={latestToken:0n,confirmedToken:0n,latestNonce:'0x12',pendingNonce:'0x12'};
test('only hashless held attempts with zero copy tokens at both reads and no pending signer nonce can retry',()=>{
 assert.equal(classifyHeldArenaMint(row,clear),'unminted');
 assert.equal(classifyHeldArenaMint(row,{...clear,latestToken:92n,confirmedToken:92n}),'already_minted');
 assert.equal(classifyHeldArenaMint(row,{...clear,latestToken:92n}),'chain_unsettled');
 assert.equal(classifyHeldArenaMint(row,{...clear,pendingNonce:'0x13'}),'pending_transactions');
 assert.equal(classifyHeldArenaMint(row,{...clear,confirmedToken:null}),'chain_unverified');
 assert.equal(classifyHeldArenaMint({...row,transaction_hash:'0xabc'},clear),'recorded_proof_held');
 assert.equal(classifyHeldArenaMint({...row,token_id:'1'},clear),'recorded_proof_held');
 assert.equal(classifyHeldArenaMint({...row,status:'stored'},clear),'not_held');
});
test('logs only structured error codes and preserves uncertain confirmed submission hash',()=>{
 const hash='0x'+'a'.repeat(64);
 assert.equal(arenaMintFailureCode({code:'INSUFFICIENT_FUNDS',message:'sensitive RPC URL'}),'INSUFFICIENT_FUNDS');
 assert.equal(arenaMintFailureCode(new Error('https://secret/api')),'UNCLASSIFIED');
 assert.equal(arenaMintFailureCode(new Error('MINT_CONFIRMATION_UNCERTAIN_RECONCILE_'+hash)),'MINT_CONFIRMATION_UNCERTAIN');
 assert.equal(uncertainMintHash(new Error('MINT_CONFIRMATION_UNCERTAIN_RECONCILE_'+hash)),hash);
 assert.equal(uncertainMintHash(new Error('NETWORK_ERROR')),null);
});
test('operator path defaults to read-only and resumes existing row only under explicit guard',()=>{
 const source=readFileSync(new URL('../scripts/reconcile-arena-mint-attempts.mjs',import.meta.url),'utf8');
 const exec=readFileSync(new URL('../server/albumArenaMintExecution.mjs',import.meta.url),'utf8');
 assert.match(source,/BEGIN READ ONLY/);
 assert.match(source,/pg_try_advisory_lock\(183725,330\)/);
 assert.match(source,/if\(unminted.length!==rows.length\|\|!funds.ready\)throw/);
 assert.match(source,/resumeHeld:true/);
 assert.match(exec,/AJINE_CONFIRM_ARENA_MINT_RECONCILIATION!=='YES'/);
 assert.match(exec,/!await confirmUnminted\(p\)/);
 assert.match(exec,/status='reconciliation_required' AND transaction_hash IS NULL AND token_id IS NULL RETURNING/);
 assert.doesNotMatch(source,/DELETE FROM|TRUNCATE|INSERT INTO/);
});
