import {strict as assert} from 'node:assert';
import {signVerifiedCustomerEmailFile,verifyCustomerEmailFile} from '../server/customerVerifiedEmailFile.mjs';
import {attachSignedVerifiedEmailFile} from '../server/customerEncryptedEmailAttach.mjs';
import {randomUUID,createHmac,createCipheriv,randomBytes,hkdfSync} from 'node:crypto';
const env={AJINE_CUSTOMER_EMAIL_HANDOFF_KEY:'a'.repeat(64),AJINE_CUSTOMER_REGISTRY_KEY:'b'.repeat(64),
 AJINE_DIRECTUS_TOKEN:'test-nft-directus-token',AJINE_CUSTOMER_CLERK_ISSUER:'https://id.example.com'};
const input={schema_version:1,event_type:'customer.email.verified',registration_id:'7',
 clerk_user_id:'user_Testabc',clerk_issuer:env.AJINE_CUSTOMER_CLERK_ISSUER,
 verified_email:'tasteefreeze333@gmail.com',verified_at:new Date().toISOString(),
 verification_source:'thirdparty_server_verified_email'};
const signed=signVerifiedCustomerEmailFile(input,{env});
assert.equal(verifyCustomerEmailFile(signed,{env}).email,input.verified_email);
assert.throws(()=>verifyCustomerEmailFile({...signed,verified_email:'other@example.com'},{env}),/SIGNATURE_INVALID/);
assert.throws(()=>signVerifiedCustomerEmailFile({...input,verified_email:'NotValid'}, {env}),/FILE_INVALID/);
const id='AJINE-CUSTOMER-'+randomUUID();
const root=Buffer.from(env.AJINE_CUSTOMER_REGISTRY_KEY,'hex');
const enc=Buffer.from(hkdfSync('sha256',root,Buffer.from('AJINE-CUSTOMER-v1'),Buffer.from('aes256gcm'),32));
const lookupKey=Buffer.from(hkdfSync('sha256',root,Buffer.from('AJINE-CUSTOMER-v1'),Buffer.from('hmacsha256'),32));
const lookup='c1_'+createHmac('sha256',lookupKey).update(input.clerk_issuer+'\0'+input.clerk_user_id).digest('hex');
const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',enc,iv);
cipher.setAAD(Buffer.from('AJINE-CUSTOMER-v1\0'+id+'\0'+lookup));
const record={clerk_user_id:input.clerk_user_id,clerk_issuer:input.clerk_issuer,first_seen_at:'2026-11-29T18:00:00Z'};
const bytes=Buffer.concat([cipher.update(JSON.stringify(record),'utf8'),cipher.final()]);
let row={id:17,ajine_customer_id:id,customer_identity_lookup:lookup,
 customer_encrypted_payload:{version:1,alg:'AES-256-GCM',iv:iv.toString('base64'),
 tag:cipher.getAuthTag().toString('base64'),ciphertext:bytes.toString('base64')},
 customer_email_lookup:null};
let patchCount=0;
const request=async(url,opts)=>{
 if(opts.method==='PATCH'){
  patchCount++;
  const body=JSON.parse(opts.body);
  assert.equal(Object.hasOwn(body,'email'),false);
  assert.equal(JSON.stringify(body).includes(input.verified_email),false);
  row={...row,...body};
  return {ok:true};
 }
 return {ok:true,json:async()=>({data:[row]})};
};
const stored=await attachSignedVerifiedEmailFile(signed,{env,request});
assert.equal(stored.outcome,'encrypted_email_attached');
assert.equal(patchCount,1);
const again=await attachSignedVerifiedEmailFile(signed,{env,request});
assert.equal(again.outcome,'existing');assert.equal(patchCount,1);
await assert.rejects(()=>attachSignedVerifiedEmailFile({...signed,signature:'f'.repeat(64)},{env,request}),/SIGNATURE_INVALID/);
assert.equal(patchCount,1);
console.log('NFT protected verified-email file crypto and idempotent vault attach: PASS');
