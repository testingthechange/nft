import test from 'node:test';
import assert from 'node:assert/strict';
import {Interface} from 'ethers';
import {compileOwnershipTransferRegistry} from '../scripts/compile-ownership-transfer-registry.mjs';
test('transfer registry compiles with expected ABI',()=>{
 const {abi,bytecode}=compileOwnershipTransferRegistry();
 assert.match(bytecode,/^[0-9a-f]+$/i);
 assert.ok(bytecode.length>100);
 const c=new Interface(abi);
 assert.equal(c.getFunction('recordTransfer').inputs.length,4);
 assert.ok(c.getEvent('OwnershipRecorded'));
 for(const name of ['recorded','latestCommitment','custody','nft','owner'])assert.ok(c.getFunction(name));
});
