import assert from 'node:assert/strict';
import {parseNftScan,validateNftScan} from '../server/publicNftScanner.mjs';
const c='0x'+'1'.repeat(40);
const tx='0x'+'a'.repeat(64);
const value=c+':1';
assert.deepEqual(parseNftScan(value),{contract:c,tokenId:'1'});
assert.deepEqual(parseNftScan('https://ajinenft.online/verify?contract='+c+'&tokenId=1'),{contract:c,tokenId:'1'});
assert.equal(parseNftScan('https://untrusted.example/verify?contract='+c+'&tokenId=1'),null);
assert.equal(parseNftScan('AJINE-JINGLE-'+'A'.repeat(64)),null);
const env={AJINE_DIRECTUS_TOKEN:'test-token'};
function requester({burn=false,missing=false}={}){
 return async (url)=>{
 const u=new URL(url);
 if(u.pathname.endsWith('NFT_Registry'))return {ok:true,json:async()=>({data:missing?[]:[{
  id:4,registration_id:'7',token_id:'1',contract_address:c,polygon_network:'polygon-amoy',
  mint_status:'minted',album_registration_link:2,transaction_hash:tx,owner_wallet:'PRIVATE-WALLET'
 }]})};
 if(u.pathname.endsWith('Abum_Registration'))return {ok:true,json:async()=>({data:[{id:2,registration_id:'7',album_copy_number:'COPY-BETA-7',registered_owner_id:'PRIVATE-OWNER'}]})};
 if(u.pathname.endsWith('Burn_Registry'))return {ok:true,json:async()=>({data:burn?[{nft_link:4,burn_status:'confirmed',burn_transaction_hash:tx}]:[]})};
 throw Error('unexpected');
 };
}
const minted=await validateNftScan(value,{env,request:requester()});
assert.equal(minted.status,'mint_recorded');
assert.equal(minted.copyNumber,'COPY-BETA-7');
assert.equal(minted.chainVerified,false);
assert.equal(minted.ownershipVerified,false);
assert(!JSON.stringify(minted).includes('PRIVATE'));
const burned=await validateNftScan(value,{env,request:requester({burn:true})});
assert.equal(burned.status,'burn_record_confirmed');
const missing=await validateNftScan(value,{env,request:requester({missing:true})});
assert.equal(missing.found,false);
assert.equal((await validateNftScan('invalid',{env})).error,'invalid_nft_identifier');
console.log('NFT_SCANNER_READ_ONLY_TEST_PASS');
