import assert from 'node:assert/strict';
import {normalizeScannerInput,validatePublicJingle} from '../server/publicScannerValidation.mjs';

const id='AJINE-JINGLE-'+'A'.repeat(64);
const env={AJINE_DIRECTUS_TOKEN:'synthetic-test-token'};
assert.equal(normalizeScannerInput(id),id);
assert.equal(normalizeScannerInput('https://ajinenft.online/verify?jingleId='+id),id);
assert.equal(normalizeScannerInput('https://other.example/verify?jingleId='+id),null);
assert.equal(normalizeScannerInput('AJINE-BURN-'+'A'.repeat(64)),null);
assert.equal(normalizeScannerInput('AJINE-JINGLE-'+'a'.repeat(64)),null);
const calls=[];
const request=async url=>{
 const u=new URL(url);calls.push(u.pathname);
 if(u.pathname.endsWith('/Jingle_Registry'))return {ok:true,json:async()=>({data:[{jingle_id:id,registration_status:'available',current_owner_reference:'private-value'}]})};
 if(u.pathname.endsWith('/Provenance_Registry'))return {ok:true,json:async()=>({data:[]})};
 throw Error('unexpected');
};
const receipt=await validatePublicJingle(id,{env,request});
assert.deepEqual(receipt,{
 ok:true,found:true,result:'registered',assetType:'jingle',
 registryStatus:'registered',provenanceStatus:'not_yet_linked',
 authenticityVerified:false,ownershipVerified:false
});
assert(!JSON.stringify(receipt).includes('private-value'));
assert.deepEqual(calls,['/items/Jingle_Registry','/items/Provenance_Registry']);
const missing=await validatePublicJingle(id,{env,request:async()=>({ok:true,json:async()=>({data:[]})})});
assert.equal(missing.found,false);
assert.equal(missing.ownershipVerified,false);
assert.deepEqual(await validatePublicJingle('invalid',{env,request}),{ok:false,error:'invalid_jingle_identifier'});
console.log('PUBLIC_SCANNER_VALIDATION_TEST_PASS');
