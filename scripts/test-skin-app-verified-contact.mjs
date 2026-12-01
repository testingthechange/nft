import {strict as assert} from 'node:assert';
import {randomUUID,randomBytes,createCipheriv,hkdfSync} from 'node:crypto';
import {saveEmailAfterVerifiedSkinPin,resolveNftMarketplaceRecipient} from '../server/skinAppVerifiedContact.mjs';
const env={AJINE_CUSTOMER_REGISTRY_KEY:'a'.repeat(64),AJINE_DIRECTUS_TOKEN:'test-token'};
const accountId='AJINE-CUSTOMER-'+randomUUID(),lookup='c1_'+'b'.repeat(64);
const key=Buffer.from(hkdfSync('sha256',Buffer.from(env.AJINE_CUSTOMER_REGISTRY_KEY,'hex'),
 Buffer.from('AJINE-CUSTOMER-v1'),Buffer.from('aes256gcm'),32));
function seal(value){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);
 c.setAAD(Buffer.from('AJINE-CUSTOMER-v1\0'+accountId+'\0'+lookup,'utf8'));
 const data=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);
 return {version:1,alg:'AES-256-GCM',iv:iv.toString('base64'),
 tag:c.getAuthTag().toString('base64'),ciphertext:data.toString('base64')};
}
let row={id:1,ajine_customer_id:accountId,customer_identity_lookup:lookup,
 account_status:'active',customer_encrypted_payload:seal({
 clerk_user_id:'user_test',clerk_issuer:'https://id.example.com',first_seen_at:new Date().toISOString()
 })};
let patches=0;
const request=async(url,opts)=>{
 if(opts.method==='PATCH'){
  patches++;const body=JSON.parse(opts.body);
  assert.deepEqual(Object.keys(body),['customer_encrypted_payload']);
  assert.equal(JSON.stringify(body).includes('tasteefreeze333@gmail.com'),false);
  row={...row,...body};return {ok:true};
 }
 return {ok:true,json:async()=>({data:[row]})};
};
let consumed=0;
const consume=async()=>{consumed++;return {issuer:'ajine_nft_pin',pinVerified:true,
 accountId,email:'tasteefreeze333@gmail.com'};};
await assert.rejects(()=>saveEmailAfterVerifiedSkinPin({challengeReceipt:'fake',env,request}),
 /NFT_PIN_VERIFIER_REQUIRED/);
assert.equal(patches,0);
const first=await saveEmailAfterVerifiedSkinPin({challengeReceipt:'server-receipt',consumeVerifiedChallenge:consume,env,request});
assert.equal(first.outcome,'verified_contact_saved');assert.equal(patches,1);
const recipient=await resolveNftMarketplaceRecipient(accountId,{env,request});
assert.deepEqual(recipient,{accountId,email:'tasteefreeze333@gmail.com',emailVerified:true});
const again=await saveEmailAfterVerifiedSkinPin({challengeReceipt:'server-receipt',consumeVerifiedChallenge:consume,env,request});
assert.equal(again.outcome,'already_verified');assert.equal(patches,1);
await assert.rejects(()=>saveEmailAfterVerifiedSkinPin({
 challengeReceipt:'fake',consumeVerifiedChallenge:async()=>({issuer:'thirdparty',pinVerified:true,accountId,email:'other@example.com'}),env,request
}),/NFT_PIN_NOT_VERIFIED/);
assert.equal(patches,1);
assert.equal(consumed,2);
console.log('NFT Skin App encrypted verified contact + marketplace resolver: PASS');
