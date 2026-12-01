// Additive schema preparation ONLY. Defaults to dry run; never auto-executes.
// Uses the existing Owners_Accounts table in NFT Directus, no plaintext emails.
const base='https://directus-on-nft.onrender.com',token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
const apply=process.argv.includes('--apply');
const route='/fields/Owners_Accounts';
const fetchFields=async()=>{const r=await fetch(base+route,{headers:{Authorization:'Bearer '+token}});
 if(!r.ok)throw Error('CUSTOMER_EMAIL_SCHEMA_READ_FAILED');return (await r.json()).data;};
const present=(await fetchFields()).find(x=>x.field==='customer_email_lookup');
if(present){if(present.type!=='string'||!present.schema?.is_unique)
 throw Error('CUSTOMER_EMAIL_SCHEMA_CONFLICT');console.log('CUSTOMER_EMAIL_LOOKUP_SCHEMA_EXISTS');}
else if(!apply)console.log('CUSTOMER_EMAIL_LOOKUP_SCHEMA_DRY_RUN');
else{
 const r=await fetch(base+route,{method:'POST',headers:{Authorization:'Bearer '+token,
 'Content-Type':'application/json'},body:JSON.stringify({
 field:'customer_email_lookup',type:'string',
 schema:{is_unique:true,is_nullable:true},
 meta:{note:'Keyed HMAC index of verified email; no plaintext customer email'}
 })});
 if(!r.ok)throw Error('CUSTOMER_EMAIL_SCHEMA_INSTALL_FAILED');
 const check=(await fetchFields()).find(x=>x.field==='customer_email_lookup');
 if(!check||check.type!=='string'||!check.schema?.is_unique)
  throw Error('CUSTOMER_EMAIL_SCHEMA_VERIFY_FAILED');
 console.log('CUSTOMER_EMAIL_LOOKUP_SCHEMA_INSTALLED');
}
